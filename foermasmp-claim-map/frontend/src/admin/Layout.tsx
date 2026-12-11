import type { ReactNode } from 'react';

export function Layout({ map, children }: { map: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col md:flex-row">
      <div className="min-h-0 flex-1">{map}</div>
      <aside className="max-h-[45%] shrink-0 overflow-y-auto border-t border-line bg-panel p-4 md:max-h-none md:w-80 md:border-t-0 md:border-l">
        {children}
      </aside>
    </div>
  );
}
