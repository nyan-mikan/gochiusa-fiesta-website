import type {Block,Line} from '../../shared/models';
import {lineKind} from '../../shared/models';
import {AppError,first,sql,now} from './core';
import {replaceSegments} from './dialogue';

export async function undoScript(
 db:D1Database, programId:string, documentId:string, userId:string,
 currentSeq:number, expectedSeq:number, targetSeq:number,
) {
 if(currentSeq!==expectedSeq)throw new AppError(409,'主持稿已更新，无法安全撤销');
 const current=await first<{type:string;payload:string}>(db,'SELECT type,payload FROM program_changes WHERE program_id=? AND seq=?',programId,currentSeq);
 const head=current?.type==='script.undo' ? (JSON.parse(current.payload) as {undo_head:number}).undo_head : currentSeq;
 if(head!==targetSeq)throw new AppError(409,'主持稿已在其他窗口更新，无法撤销上一步');
 const entry=await first<{action:string;before_json:string;after_json:string}>(db,
  "SELECT action,before_json,after_json FROM script_history WHERE document_id=? AND actor_id=? AND json_extract(after_json,'$.seq')=?",
  documentId,userId,targetSeq);
 if(!entry)throw new AppError(409,'找不到可撤销的主持稿操作');
 const previous=JSON.parse(entry.before_json);
 const result=JSON.parse(entry.after_json) as {id:string;line?:Line;ids?:string[]};
 const time=now(), statements:D1PreparedStatement[]=[];
 const restoreDeleted=(line:Line)=>sql(db,'UPDATE script_lines SET deleted_at=NULL,version=version+1,updated_by=?,updated_at=? WHERE id=?',userId,time,line.id);
 const archiveLine=(id:string)=>sql(db,'UPDATE script_lines SET deleted_at=?,version=version+1,updated_by=?,updated_at=? WHERE id=?',time,userId,time,id);
 const bumpBlock=(id:string)=>sql(db,'UPDATE script_blocks SET version=version+1 WHERE id=?',id);
 const bumpDocument=()=>sql(db,'UPDATE script_documents SET structure_version=structure_version+1 WHERE id=?',documentId);
 function restoreLine(line:Line) {
  const kind=lineKind(line),segments=kind==='dialogue'?line.segments:undefined;
  return [sql(db,'UPDATE script_lines SET speaker_id=?,text=?,direction=?,kind=?,delivery_mode=?,version=version+1,updated_by=?,updated_at=? WHERE id=?',
   segments||kind!=='dialogue'?null:line.speaker_id,segments?'':line.text,line.direction,kind,segments?'segments':'single',userId,time,line.id),
   ...replaceSegments(db,line.id,segments)];
 }
 function undoInsert(id:string,line:Pick<Line,'block_id'|'position'>) {
  return [archiveLine(id),sql(db,'UPDATE script_lines SET position=position-1 WHERE block_id=? AND deleted_at IS NULL AND position>?',line.block_id,line.position)];
 }
 switch(entry.action){
  case 'line.add': {
   const line=result.line!;
   statements.push(...undoInsert(line.id,line),bumpBlock(line.block_id));
   break;
  }
  case 'line.update': statements.push(...restoreLine(previous as Line));break;
  case 'line.delete':
  case 'line.delete-many': {
   const lines:Line[]=Array.isArray(previous)?previous:[previous];
   const ids=JSON.stringify(lines.map(l=>l.id));
   statements.push(sql(db,'UPDATE script_lines SET deleted_at=NULL,version=version+1,updated_by=?,updated_at=? WHERE id IN(SELECT value FROM json_each(?))',userId,time,ids),
    sql(db,'UPDATE script_blocks SET version=version+1 WHERE id IN(SELECT block_id FROM script_lines WHERE id IN(SELECT value FROM json_each(?)))',ids));
   break;
  }
  case 'line.reorder': {
   const positions=JSON.stringify((previous as Line[]).map(l=>[l.id,l.position]));
   statements.push(sql(db,"UPDATE script_lines SET position=json_extract(j.value,'$[1]') FROM json_each(?) j WHERE id=json_extract(j.value,'$[0]')",positions),bumpBlock(result.id));
   break;
  }
  case 'line.split': {
   if(!result.ids?.[0])throw new AppError(409,'这次拆分没有撤销记录');
   const line=previous as Line;
   statements.push(...undoInsert(result.ids[0],{block_id:line.block_id,position:line.position+1}),...restoreLine(line),bumpBlock(line.block_id));
   break;
  }
  case 'line.merge': {
   if(!Array.isArray(previous))throw new AppError(409,'这次合并没有撤销记录');
   const [line,next]=previous as [Line,Line];
   statements.push(...restoreLine(line),restoreDeleted(next),bumpBlock(line.block_id));
   break;
  }
  case 'block.add':
   statements.push(sql(db,'UPDATE script_blocks SET deleted_at=?,version=version+1 WHERE id=?',time,result.id),bumpDocument());break;
  case 'block.delete':
   statements.push(sql(db,'UPDATE script_blocks SET deleted_at=NULL,version=version+1 WHERE id=?',result.id),bumpDocument());break;
  case 'block.update': {
   const block=previous as Block;
   statements.push(sql(db,'UPDATE script_blocks SET title=?,scene=?,before_program_item_id=?,at_end=?,at_start=?,opening=?,anchor_label=?,position=?,estimated_seconds=?,version=version+1 WHERE id=?',
    block.title,block.scene??'',block.before_program_item_id,block.at_end,block.at_start??0,block.opening,block.anchor_label,block.position,block.estimated_seconds,block.id),bumpDocument());
   break;
  }
  default:throw new AppError(422,'此操作无法用快捷键撤销');
 }
 return statements;
}
