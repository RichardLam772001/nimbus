import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../api";
import type { AnswerResult, Cat, CatsResponse, Interaction, PetResult, Progress } from "../types";

interface CatContextValue {
  cats: Cat[];
  progress: Progress | null;
  /** The cat right answers go to. */
  active: Cat | null;
  refresh: () => Promise<void>;
  feedNext: (key: string) => Promise<void>;
  rename: (key: string, name: string) => Promise<void>;
  applyAnswer: (result: AnswerResult) => void;
  /** Spend an earned pet on the cat being fed. */
  pet: (kind: Interaction) => Promise<PetResult>;
}

const CatContext = createContext<CatContextValue | null>(null);

export function CatProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<CatsResponse | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await api.cats());
    } catch {
      // Pages show their own errors; the cats keep their last state.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const feedNext = useCallback(async (key: string) => setData(await api.feedNext(key)), []);
  const rename = useCallback(async (key: string, name: string) => setData(await api.renameCat(key, name)), []);

  const applyAnswer = useCallback((result: AnswerResult) => {
    setData((prev) => {
      if (!prev) return prev;
      const changed = new Map([result.cat, ...result.unlocked].map((c) => [c.key, c]));
      return { progress: result.progress, cats: prev.cats.map((c) => changed.get(c.key) ?? c) };
    });
  }, []);

  const cats = data?.cats ?? [];
  const progress = data?.progress ?? null;
  const active = cats.find((c) => c.key === progress?.active_cat) ?? null;

  const pet = useCallback(
    async (kind: Interaction) => {
      const result = await api.petCat(progress?.active_cat ?? "nimbus", kind);
      setData((prev) => prev && { progress: result.progress, cats: prev.cats.map((c) => (c.key === result.cat.key ? result.cat : c)) });
      return result;
    },
    [progress?.active_cat],
  );

  return (
    <CatContext.Provider value={{ cats, progress, active, refresh, feedNext, rename, applyAnswer, pet }}>
      {children}
    </CatContext.Provider>
  );
}

export function useCats() {
  const value = useContext(CatContext);
  if (!value) throw new Error("useCats must be used inside CatProvider");
  return value;
}
