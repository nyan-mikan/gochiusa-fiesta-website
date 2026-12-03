<script setup lang="ts">
import {computed} from 'vue';
import MatchSelect from './MatchSelect.vue';
import {programTypes,selectedTypes,typeKey} from '../../shared/program-types';

defineOptions({inheritAttrs:false});
const props=defineProps<{primary:string|null;additional?:string[];disabled?:boolean}>();
const emit=defineEmits<{change:[types:string[]]}>();
const values=computed(()=>selectedTypes(props.primary,props.additional));
const keys=computed(()=>values.value.map(typeKey));
const options=computed(()=>[...new Set([...programTypes,...keys.value])].map(type=>({value:type,label:type})));

function toggle(type:string){
 emit('change',keys.value.includes(type) ? values.value.filter(value=>typeKey(value)!==type) : [...values.value,type]);
}
</script>

<template>
 <MatchSelect v-bind="$attrs" label="节目类型" :model-value="keys[0]??null" :checked-values="keys"
  :options="options" :disabled="disabled" placeholder="请选择节目类型"
  @toggle="toggle"/>
</template>
