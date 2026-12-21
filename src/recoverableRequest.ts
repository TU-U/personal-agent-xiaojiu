import {api,ApiError} from './api';

type Method='POST'|'PATCH';
export type PendingRequest={path:string;method?:Method;body:Record<string,unknown>};
type Options={
 key:string;
 accepts:(request:PendingRequest)=>boolean;
 missing:string;
 conflict:string;
 storageError:string;
 changedEvent?:string;
 clearOnError?:(error:ApiError,request:PendingRequest)=>boolean;
};

export function recoverableRequest(options:Options){
 let inFlight:Promise<unknown>|null=null;
 const changed=()=>{if(options.changedEvent)window.dispatchEvent(new Event(options.changedEvent));};
 function pending():PendingRequest|null{
  try{
   const value=JSON.parse(sessionStorage.getItem(options.key)||'null');
   return value&&typeof value.path==='string'&&typeof value.body?.opId==='string'&&options.accepts(value)?value:null;
  }catch{return null;}
 }
 function retry():Promise<unknown>{
  if(inFlight)return inFlight;
  const request=pending();
  if(!request)return Promise.reject(new Error(options.missing));
  inFlight=api(request.path,{method:request.method||'POST',body:JSON.stringify(request.body)})
   .then(result=>{sessionStorage.removeItem(options.key);return result;})
   .catch(error=>{
    if(error instanceof ApiError&&((error.status>=400&&error.status<500)||options.clearOnError?.(error,request))){
     sessionStorage.removeItem(options.key);
    }
    throw error;
   }).finally(()=>{inFlight=null;changed();});
  return inFlight;
 }
 async function send(path:string,body:Record<string,unknown>,method:Method='POST'){
  const request=pending();
  if(request){
   const {opId,...previous}=request.body;
   if(request.path!==path||(request.method||'POST')!==method||JSON.stringify(previous)!==JSON.stringify(body)){
    throw new Error(options.conflict);
   }
  }else{
   const opId=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
   try{sessionStorage.setItem(options.key,JSON.stringify({path,method,body:{...body,opId}}));}
   catch{throw new Error(options.storageError);}
   changed();
  }
  return retry();
 }
 return {pending,retry,send};
}
