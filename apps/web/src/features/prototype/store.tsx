import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { readDemo, seedDemo, storageKey, type DemoState } from "./model";
const Context = createContext<{
  data: DemoState;
  setData: Dispatch<SetStateAction<DemoState>>;
  reset: () => void;
  saved: boolean;
} | null>(null);
export function DemoProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(() => {
    try {
      return readDemo(localStorage);
    } catch {
      return seedDemo();
    }
  });
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [data]);
  return (
    <Context.Provider
      value={{ data, setData, reset: () => setData(seedDemo()), saved }}
    >
      {children}
    </Context.Provider>
  );
}
export function useDemo() {
  const context = useContext(Context);
  if (!context) throw new Error("DemoProvider is required");
  return context;
}
