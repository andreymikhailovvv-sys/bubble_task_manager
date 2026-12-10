import {createContext,useContext,useLayoutEffect,useState,type ReactNode} from 'react';
import './WorkTheme.css';

export type WorkTheme = 'light'|'dark';
const KEY='planirovych.work.theme';
function initialTheme():WorkTheme {
  try {
    const saved=window.localStorage.getItem(KEY);
    if(saved==='light'||saved==='dark')return saved;
  }catch{/* browser storage may be disabled */}
  return 'light';
}
const ThemeContext=createContext<{theme:WorkTheme;toggle:()=>void}>({theme:'light',toggle:()=>{}});
export function WorkThemeProvider({children}:{children:ReactNode}){
  const [theme,setTheme]=useState<WorkTheme>(initialTheme);
  // Shared components use body[data-theme]; restore the previous value
  // on unmount, particularly when leaving the local Work preview.
  useLayoutEffect(()=>{
    const html=document.documentElement;
    const previousWork=html.dataset.workTheme;
    const previousBody=document.body.dataset.theme;
    return()=>{
      if(previousWork===undefined)delete html.dataset.workTheme;else html.dataset.workTheme=previousWork;
      if(previousBody===undefined)delete document.body.dataset.theme;else document.body.dataset.theme=previousBody;
    };
  },[]);
  useLayoutEffect(()=>{
    document.documentElement.dataset.workTheme=theme;
    document.body.dataset.theme=theme;
    try{window.localStorage.setItem(KEY,theme);}catch{/* preference is optional */}
  },[theme]);
  return <ThemeContext.Provider value={{theme,toggle:()=>setTheme(value=>value==='light'?'dark':'light')}}>{children}</ThemeContext.Provider>;
}
export function WorkThemeToggle(){
  const {theme,toggle}=useContext(ThemeContext);
  const title=theme==='light'?'Включить тёмную тему':'Включить светлую тему';
  return <button type="button" className="work-theme-toggle" aria-label={title} aria-pressed={theme==='dark'} title={title} onClick={toggle}>
    {theme==='light'?'☾ Тёмная':'☀ Светлая'}
  </button>;
}

export const useWorkTheme=()=>useContext(ThemeContext);
