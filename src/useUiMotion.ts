import {useEffect,useLayoutEffect,useRef} from 'react';

const reducedMotionQuery='(prefers-reduced-motion: reduce)';
const staticButtons='.note-card-body,.capture-prompt,.pet-buddy-button,.brand-button,.sliding-tabs>button';

/** Small visual feedback only: never delay navigation or remount page state. */
export function useUiMotion(page:string,ready:boolean) {
  const mainRef=useRef<HTMLElement>(null);

  useLayoutEffect(()=>{
    const main=mainRef.current;
    const preference=window.matchMedia(reducedMotionQuery);
    if(!ready||!main||preference.matches||typeof main.animate!=='function')return;
    // Opacity keeps nested fixed dialogs anchored to the viewport.
    const animation=main.animate([{opacity:.65},{opacity:1}],{
      duration:190,easing:'ease-out',
    });
    const stop=()=>{if(preference.matches)animation.cancel();};
    preference.addEventListener('change',stop);
    return ()=>{animation.cancel();preference.removeEventListener('change',stop);};
  },[page,ready]);

  useEffect(()=>{
    const preference=window.matchMedia(reducedMotionQuery);
    const running=new Map<HTMLButtonElement,Animation>();
    const cancelAll=()=>{for(const animation of running.values())animation.cancel();running.clear();};
    const onPreferenceChange=()=>{if(preference.matches)cancelAll();};
    const onClick=(event:MouseEvent)=>{
      const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('button'):null;
      if(preference.matches||!button||typeof button.animate!=='function'
        ||button.matches(':disabled,[aria-disabled="true"],'+staticButtons)
        ||button.closest('[inert],.desktop-pet-mode'))return;
      running.get(button)?.cancel();
      // Independent scale composes with existing hover translations and shadows.
      const animation=button.animate([
        {scale:.96,offset:0},
        {scale:1.025,offset:.65},
        {scale:1,offset:1},
      ],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
      running.set(button,animation);
      const clear=()=>{if(running.get(button)===animation)running.delete(button);};
      animation.addEventListener('finish',clear,{once:true});
      animation.addEventListener('cancel',clear,{once:true});
    };
    document.addEventListener('click',onClick,true);
    preference.addEventListener('change',onPreferenceChange);
    return ()=>{
      document.removeEventListener('click',onClick,true);
      preference.removeEventListener('change',onPreferenceChange);
      cancelAll();
    };
  },[]);

  return mainRef;
}
