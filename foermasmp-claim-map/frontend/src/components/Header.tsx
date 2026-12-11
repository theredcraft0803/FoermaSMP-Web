import type { ReactNode } from 'react';

export function Header({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-line bg-panel px-3 py-2 sm:px-4">
      <img src="/favicon.svg" alt="" className="size-7 shrink-0" />
      <h1 className="truncate font-semibold tracking-wide">{title}</h1>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}
