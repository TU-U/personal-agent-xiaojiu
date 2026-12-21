import {useEffect,useState} from 'react';
import {contractGet,contractPost} from '../api';
import {ErrorBanner} from '../components';
export default function TaskQuietHours(){
 const [hours,setHours]=useState({quietStart:22,quietEnd:8}),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{let active=true;void contractGet('getWorkTasksSettings','/work-tasks/settings').then(value=>{if(active){setHours(value);setLoaded(true);}}).catch(error=>{if(active)setError(error.message);});return()=>{active=false;};},[]);
 return <section className="settings-panel"><h2>小九的全局安静时段</h2><p className="panel-description">各任务的开始、结束和稍后提醒在任务里安排；这里统一设置免打扰时段。起止小时相同表示不设安静时段。</p><ErrorBanner message={error}/><form onSubmit={async event=>{event.preventDefault();setBusy(true);setError('');setNotice('');try{await contractPost('postWorkTasksSettings','/work-tasks/settings',hours);setNotice('全局安静时段已保存');}catch(error){setError((error as Error).message);}finally{setBusy(false);}}}><div className="form-row"><label>安静时段开始（小时）<input type="number" min={0} max={23} required value={hours.quietStart} disabled={!loaded||busy} onChange={e=>setHours({...hours,quietStart:Number(e.target.value)})}/></label><label>结束（小时）<input type="number" min={0} max={23} required value={hours.quietEnd} disabled={!loaded||busy} onChange={e=>setHours({...hours,quietEnd:Number(e.target.value)})}/></label></div><button className="btn secondary" disabled={!loaded||busy}>保存安静时段</button>{notice&&<p role="status">{notice}</p>}</form></section>;
}
