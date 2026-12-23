/** Where someone left off in each tune. On this device only. */
const KEY = (id: string) => `ott-place-${id}`;

export const placeIn = (id: string): number => {
  try {
    return Number(window.localStorage.getItem(KEY(id))) || 0;
  } catch {
    return 0;
  }
};

export const keepPlace = (id: string, note: number) => {
  try {
    if (note) window.localStorage.setItem(KEY(id), String(note));
    else window.localStorage.removeItem(KEY(id));
  } catch {
    // private browsing: they start from the top next time
  }
};
