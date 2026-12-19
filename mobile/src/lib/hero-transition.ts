import { create } from 'zustand';

export type HeroRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadius: number;
};

export type ActiveHero = {
  key: string;
  entityId: string;
  uri: string;
  from: HeroRect;
  to: HeroRect | null;
  phase: 'opening' | 'returning';
};

type HeroState = {
  active: ActiveHero | null;
  begin: (input: { entityId: string; uri: string; from: HeroRect; sourceRoute?: string }) => void;
  setDestination: (entityId: string, to: HeroRect) => void;
  returnHero: (entityId?: string) => boolean;
  complete: (key: string) => void;
  clear: () => void;
};

let heroSequence = 0;

export const useHeroStore = create<HeroState>((set, get) => ({
  active: null,
  begin: ({ entityId, uri, from, sourceRoute }) => {
    if (!uri) return;
    heroSequence += 1;
    set({
      active: {
        key: `${entityId}:${sourceRoute ?? 'root'}:${heroSequence}`,
        entityId,
        uri,
        from,
        to: null,
        phase: 'opening',
      },
    });
  },
  setDestination: (entityId, to) => {
    const active = get().active;
    if (!active || active.entityId !== entityId || active.phase === 'returning') return;
    set({ active: { ...active, to } });
  },
  returnHero: (entityId) => {
    const active = get().active;
    if (!active || active.to == null || (entityId && active.entityId !== entityId)) return false;
    set({ active: { ...active, phase: 'returning' } });
    return true;
  },
  complete: (key) => {
    if (get().active?.key === key) set({ active: null });
  },
  clear: () => set({ active: null }),
}));
