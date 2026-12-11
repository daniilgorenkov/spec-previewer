import { useEffect, useState } from 'react';
import { layoutArchitecture, type LayoutInput } from './architecture-layout';

export function useArchitectureLayout(input: LayoutInput) {
  const [result,setResult] = useState<{input:LayoutInput;layout?:Awaited<ReturnType<typeof layoutArchitecture>>;error?:string}>();
  useEffect(() => {
    let active = true;
    layoutArchitecture(input).then(
      layout => { if (active) setResult({input,layout}); },
      error => { if (active) setResult({input,error:String(error)}); }
    );
    return () => { active = false; };
  },[input]);
  return result?.input === input ? result : {layout:undefined,error:undefined};
}
