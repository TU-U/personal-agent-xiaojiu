import {useRef,useState} from 'react';
import {api} from './api';
import type {Note} from './types';
import ImportFile from './ImportFile';
import Recorder from './Recorder';

export function useLibraryCapture(modelEnabled:boolean|undefined,refresh:()=>Promise<void>,setEditor:(note:Note)=>void,notify:(message:string)=>void,setError:(message:string)=>void){
 const input=useRef<HTMLInputElement>(null);
 const [recording,setRecording]=useState(false), [importingFile,setImportingFile]=useState<File|null>(null);
 async function finishImportedNote(imported:Note){let n=imported;await refresh().catch(()=>setError('原件已保存，但列表暂时未刷新；请稍后刷新页面。'));if(modelEnabled&&n.type!=='audio'&&(n.content.trim()||n.type==='image')){try{n=await api<Note>('/notes/'+n.id+'/summarize',{method:'POST'});notify('原件已保存，AI 归纳完成');await refresh().catch(()=>setError('AI 归纳已保存，但列表暂时未刷新；请稍后刷新页面。'));}catch(e){setError('原件已保存，但归纳失败：'+(e as Error).message);}}else notify(n.type==='audio'?'录音已保存；转写后才能归纳内容':'文件已保存');setEditor(n);}
 function importFile(file:File){setError('');if(file.size>25*1024*1024){setError('文件超过 25 MB，请压缩或拆分后导入。');return;}if(!/\.(txt|md|markdown|csv|json|pdf|docx|png|jpg|jpeg|webp|gif|mp3|wav|m4a|webm|ogg)$/i.test(file.name)){setError('暂不支持这个格式。可导入文字、文档、图片或音频。');return;}setImportingFile(file);if(input.current)input.current.value='';}
 return {input,recording,setRecording,importingFile,setImportingFile,importFile,finishImportedNote,recordingSaved:(note:Note)=>{setRecording(false);setEditor(note);void refresh().catch(()=>{});notify('录音已保存');}};
}

export function LibraryCapture({capture}:{capture:ReturnType<typeof useLibraryCapture>}){
 const {input,recording,setRecording,importingFile,setImportingFile,importFile,finishImportedNote,recordingSaved}=capture;
 return <>
 <input ref={input} type="file" className="hidden" accept=".txt,.md,.markdown,.csv,.json,.pdf,.docx,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.webm,.ogg" onChange={e=>{const file=e.target.files?.[0];if(file)void importFile(file);}} aria-label="选择导入文件"/>
{recording&&<Recorder onClose={()=>setRecording(false)} onSaved={recordingSaved}/>}{importingFile&&<ImportFile file={importingFile} onClose={()=>setImportingFile(null)} onImported={finishImportedNote}/>}</>;
}
