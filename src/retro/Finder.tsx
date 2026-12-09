import { useEffect, useRef, useState } from 'react';
import { Window } from './Window';
import { useOs } from './osState';
import { homeTree, nodeAction, type TreeNode } from './siteTree';

const ICONS: Record<string, string> = {
  folder: '📁',
  section: '📄',
  doc: '📄',
  app: '🧩',
  game: '🎮',
  portfolio: '🌐',
  repo: '📦',
};

function isContainer(n: TreeNode) {
  return !!n.children && n.children.length > 0;
}

/**
 * The Computer icon opens this: a macOS column-view (Miller columns) of the
 * site map. Folders drill into the next column; a section/doc opens its desktop
 * window; an app/game/portfolio opens inside Safari.
 */
export function FinderWindow() {
  const { launch, openWindow } = useOs();
  // `selection[i]` is the node chosen in column i (column 0 lists ~'s children).
  const [selection, setSelection] = useState<TreeNode[]>([]);
  const [info, setInfo] = useState<TreeNode | null>(null);
  const colsRef = useRef<HTMLDivElement>(null);

  // Keep the newest column / preview in view (like macOS Finder) on narrow windows.
  useEffect(() => {
    const el = colsRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [selection]);

  // Build the columns from the selection chain.
  const columns: TreeNode[][] = [homeTree.children ?? []];
  for (const node of selection) {
    if (isContainer(node)) columns.push(node.children ?? []);
  }

  const chooseInColumn = (colIdx: number, node: TreeNode) => {
    setSelection((sel) => [...sel.slice(0, colIdx), node]);
    setInfo(node.kind === 'doc' && node.text ? node : null);
  };

  const activate = (node: TreeNode) => {
    const a = nodeAction(node);
    if (a.kind === 'window') openWindow(a.winKey);
    else if (a.kind === 'safari') launch(a);
    else if (a.kind === 'info') setInfo(node);
    // folder: selecting it already expanded the next column.
  };

  const deepest = selection[selection.length - 1];
  const trail = ['Macintosh HD', 'lily', ...selection.map((n) => n.name)];

  return (
    <Window winKey="finder" seoTitle="Finder" seoDescription="Browse Lily's site as a Mac filesystem.">
      <div className="winbody fdrbody">
        <div className="fdrpath">{trail.join('  ›  ')}</div>
        <div className="fdrcols" ref={colsRef}>
          {columns.map((items, colIdx) => (
            <ul className="fdrcol" key={colIdx}>
              {items.map((node) => {
                const selected = selection[colIdx]?.name === node.name;
                return (
                  <li key={node.name}>
                    <button
                      type="button"
                      className={`fdritem${selected ? ' sel' : ''}`}
                      onClick={() => chooseInColumn(colIdx, node)}
                      onDoubleClick={() => activate(node)}
                    >
                      <span className="fdrico" aria-hidden="true">
                        {ICONS[node.kind] ?? '📄'}
                      </span>
                      <span className="fdrname">{node.name}</span>
                      {isContainer(node) && <span className="fdrchev" aria-hidden="true">›</span>}
                      {node.status === 'coming-soon' && <span className="fdrsoon">soon</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}

          {/* preview column for the deepest selected item */}
          {deepest && !isContainer(deepest) && (
            <div className="fdrprev">
              <div className="fdrprevico" aria-hidden="true">
                {ICONS[deepest.kind] ?? '📄'}
              </div>
              <div className="fdrprevname px">{deepest.name}</div>
              {deepest.description && <p className="ui fdrprevdesc">{deepest.description}</p>}
              {info?.text && <pre className="fdrprevtext">{info.text}</pre>}
              {nodeAction(deepest).kind !== 'info' && (
                <button type="button" className="btn blue" onClick={() => activate(deepest)}>
                  {nodeAction(deepest).kind === 'safari' ? 'Open in Safari' : 'Open'}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="fdrhint">
          <span className="on-mouse">Double-click to open</span>
          <span className="on-touch">Tap, then Open</span> · folders drill in · repos &amp; games open in Safari
        </div>
      </div>
    </Window>
  );
}
