import {onBeforeUnmount,onMounted,watch} from 'vue';
import {notify} from './messages';

type UndoAction = {scope: symbol; run: () => void | Promise<void>; dialog?: HTMLDialogElement; inputVersion?: number};
const history: UndoAction[] = [];
const limit = 60;
let undoing = false;
let lastInput: EventTarget | null = null;
let inputInProgress: EventTarget | null = null;
let inputVersion = 0;
const trackedInputs = new WeakSet<EventTarget>();

function remember(action: UndoAction, page: boolean) {
 if (undoing) return;
 if (inputInProgress) trackedInputs.add(inputInProgress);
 history.push({...action,inputVersion,dialog:page ? undefined : document.querySelector('dialog[open]')??undefined});
 if (history.length > limit) history.shift();
}

export function useUndo(action?: () => void | Promise<void>, available = () => true) {
 const scope = Symbol();
 const clear = () => {
  for (let i = history.length - 1; i >= 0; i--) {
   if (history[i]?.scope === scope) history.splice(i, 1);
  }
 };
 let fallback: typeof action;
 function runFallback() {if (available()) return fallback?.();}
 onMounted(() => {fallback = action;if (fallback) fallbacks.push(runFallback);});
 onBeforeUnmount(() => {clear();const index = fallbacks.indexOf(runFallback);if (index >= 0) fallbacks.splice(index, 1);});
 return {
  clear,
  record(run: UndoAction['run'], options?: {page:boolean}) {remember({scope,run},options?.page??false);},
 };
}

const fallbacks: (() => void | Promise<void>)[] = [];

export function watchUndo<T>(read: () => T, restore: (value: T) => void, options: {ready?: () => boolean; scope?: () => unknown} = {}) {
 const {clear,record} = useUndo();
 watch(() => [options.ready?.() ?? true, options.scope?.(), JSON.stringify(read())] as const, ([ready,scope,value],[wasReady,oldScope,previous]) => {
  if (scope !== oldScope) {clear();return;}
  if (!ready || !wasReady || value === previous || undoing) return;
  record(() => {if (options.ready?.() ?? true) restore(JSON.parse(previous) as T);});
 });
 return clear;
}

function isTextEditor(target: EventTarget | null) {
 return target instanceof HTMLElement && (target.isContentEditable ||
  target instanceof HTMLTextAreaElement && !target.readOnly ||
  target instanceof HTMLInputElement && !target.readOnly && /^(text|search|email|url|tel|password|number)$/.test(target.type));
}

function undoFor(target:EventTarget|null) {
 const dialog=document.querySelector('dialog[open]');
 let latest:UndoAction|undefined;
 for(let index=history.length-1;index>=0;index--){
  const action=history[index]!;
  if(action.dialog&&!action.dialog.open){history.splice(index,1);continue;}
  if(action.dialog===(dialog??undefined)){latest=action;break;}
 }
 const fallback=dialog?undefined:fallbacks.at(-1);
 if(!latest&&!fallback)return;

 const native=isTextEditor(target) && target instanceof HTMLElement &&
  !target.closest('[data-app-undo]') && lastInput===target &&
  !trackedInputs.has(target) && latest?.inputVersion!==inputVersion;
 return {
  native,
  async run(){
   if(undoing)return;
   undoing=true;
   try{
    if(latest){
     const index=history.indexOf(latest);
     if(index<0)return;
     history.splice(index,1);
     await latest.run();
    }else await fallback?.();
   }catch(error){notify('E',(error as Error).message);}
   finally{undoing=false;}
  },
 };
}

export function installUndo() {
 const platform=(navigator as Navigator & {userAgentData?:{platform?:string}}).userAgentData?.platform||navigator.platform;
 const apple=/^(Mac|iPad|iPhone|iPod)/i.test(platform);
 document.addEventListener('input',event=>{
  if(!isTextEditor(event.target))return;
  inputVersion++;
  lastInput=event.target;
  inputInProgress=event.target;
  setTimeout(()=>{if(inputInProgress===event.target)inputInProgress=null;},0);
 },true);

 // The OS Edit menu can issue Undo without dispatching a keydown.
 document.addEventListener('beforeinput',event=>{
  if(event.defaultPrevented||!(event instanceof InputEvent)||event.inputType!=='historyUndo'||!event.cancelable)return;
  const undo=undoFor(event.target);
  if(!undo||undo.native)return;
  event.preventDefault();
  void undo.run();
 },true);

 window.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.repeat||event.isComposing||event.shiftKey||event.altKey)return;
  if(apple ? !event.metaKey||event.ctrlKey : !event.ctrlKey||event.metaKey)return;
  const key=event.key.toLowerCase();
  // Honor the layout's Z key. Some IMEs only expose the physical key for modified shortcuts.
  if(key!=='z'&&(event.code!=='KeyZ'||/^[a-z]$/.test(key)))return;
  const target=event.target,undo=undoFor(target);
  if(!undo)return;
  if(undo.native){
   let handled=false;
   const input=(change:Event)=>{if(change.target===target)handled=true;};
   document.addEventListener('input',input,true);
   setTimeout(()=>{
    document.removeEventListener('input',input,true);
    if(!handled&&document.activeElement===target)void undo.run();
   },0);
   return;
  }
  event.preventDefault();
  void undo.run();
 });
}
