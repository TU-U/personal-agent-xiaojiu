import {contractPost} from './api';
import {useState} from 'react';
import {MessageCircle} from 'lucide-react';

import {ErrorBanner} from './components';

export default function DiscussSource({id,kind,onOpened,showIcon=false}:{showIcon?:boolean;id:string;kind:'note'|'event'|'libraryFile';onOpened?:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function open(){if(busy)return;setBusy(true);setError('');try{const target=await contractPost('postSourceThreads','/source-threads',{id,kind});sessionStorage.setItem('sourceDiscussion',JSON.stringify(target));onOpened?.();location.hash='assistant';window.dispatchEvent(new Event('source-discussion'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <span><button className="btn secondary" aria-label={busy?'打开讨论…':'与搭子讨论'} disabled={busy} onClick={()=>void open()}>{showIcon&&<MessageCircle size={16} aria-hidden="true"/>}<span className="discuss-label">{busy?'打开讨论…':'与搭子讨论'}</span></button><ErrorBanner message={error}/></span>;
}
