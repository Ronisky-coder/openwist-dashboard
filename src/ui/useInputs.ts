import { useApp } from '../state/store';
import { parseInput, type InputSpec } from './gridBuilders';

/** Returns an onCommit handler for grids made of five-year input series. */
export function useSeriesCommit(specs: InputSpec[], years: string[]) {
  const editInput = useApp((s) => s.editInput);
  return (rowId: string, col: number, text: string): string | null => {
    const s = specs.find((x) => x.id === rowId);
    if (!s) return null;
    const r = parseInput(s, text);
    if ('error' in r) return r.error;
    editInput([...s.path, col], r.value, s.area, `${s.label} ${years[col]}`);
    return null;
  };
}
