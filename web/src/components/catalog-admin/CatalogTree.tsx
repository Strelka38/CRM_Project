import type { DragEvent, MouseEvent } from "react";
import { SideDrawer } from "@/components/ui";
import { IconChevronDown, IconChevronRight } from "@/components/ui/icons";
import { isFolderDropBlocked } from "@/lib/catalog-move";
import { FirmTag, TypeGlyph } from "./glyphs";
import type {
  CatalogKit,
  CatalogRowProps,
  Category,
  Item,
} from "./types";

export const TREE_INDENT = 18;
export const GUIDE_X = 10;

export function TreeConnectors({
  depth,
  isLast,
  isFirst,
  ancestorContinue,
}: {
  depth: number;
  isLast: boolean;
  isFirst: boolean;
  ancestorContinue: boolean[];
}) {
  if (depth <= 0) return null;
  const parentLevel = depth - 1;
  const guideLeft = parentLevel * TREE_INDENT + GUIDE_X;
  const elbowWidth = TREE_INDENT - 2;
  return (
    <>
      {ancestorContinue.map((cont, level) =>
        cont ? (
          <span
            key={`anc-${level}`}
            className="catalog-tree-guide"
            style={{
              left: level * TREE_INDENT + GUIDE_X,
              top: 0,
              bottom: 0,
              width: 1,
            }}
            aria-hidden
          />
        ) : null,
      )}
      <span
        className="catalog-tree-guide"
        style={{
          left: guideLeft,
          top: isFirst ? -6 : 0,
          width: 1,
          height: isLast
            ? isFirst
              ? "calc(50% + 6px)"
              : "50%"
            : isFirst
              ? "calc(100% + 6px)"
              : "100%",
        }}
        aria-hidden
      />
      <span
        className="catalog-tree-guide"
        style={{
          left: guideLeft,
          top: "50%",
          width: elbowWidth,
          height: 1,
        }}
        aria-hidden
      />
    </>
  );
}

type NodePlacement = {
  depth: number;
  isLast: boolean;
  isFirst: boolean;
  ancestorContinue: boolean[];
};

export function CatalogTreeItemNode({
  item,
  depth,
  isLast,
  isFirst,
  ancestorContinue,
  selectedItemId,
  openItemEditor,
}: NodePlacement & {
  item: Item;
  selectedItemId: string | null;
  openItemEditor: (item: Item) => void;
}) {
  const isSelected = selectedItemId === item.id;

  return (
    <div className="relative">
      <TreeConnectors
        depth={depth}
        isLast={isLast}
        isFirst={isFirst}
        ancestorContinue={ancestorContinue}
      />
      <div
        className={`group relative z-[1] flex items-center gap-1 rounded-md ${
          isSelected ? "bg-[var(--selected)]" : "hover:bg-[var(--header-hover)]"
        }`}
        style={{ paddingLeft: depth * TREE_INDENT }}
      >
        <span className="w-5 shrink-0" aria-hidden />
        <button
          type="button"
          onClick={() => openItemEditor(item)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1 pr-1 text-left text-xs font-medium text-[var(--ink)]"
          title={item.name}
        >
          <TypeGlyph kind={item.itemKind || "EQUIPMENT"} />
          <span className="min-w-0 truncate">{item.name}</span>
          <FirmTag owners={item.owners} owner={item.owner} />
        </button>
      </div>
    </div>
  );
}

export function CatalogTreeKitNode({
  kit,
  depth,
  isLast,
  isFirst,
  ancestorContinue,
  selectedKitId,
  selectKit,
}: NodePlacement & {
  kit: CatalogKit;
  selectedKitId: string | null;
  selectKit: (kit: CatalogKit) => void;
}) {
  const isSelected = selectedKitId === kit.id;
  return (
    <div className="relative">
      <TreeConnectors
        depth={depth}
        isLast={isLast}
        isFirst={isFirst}
        ancestorContinue={ancestorContinue}
      />
      <div
        className={`group relative z-[1] flex items-center gap-1 rounded-md ${
          isSelected ? "bg-[var(--selected)]" : "hover:bg-[var(--header-hover)]"
        }`}
        style={{ paddingLeft: depth * TREE_INDENT }}
      >
        <span className="w-5 shrink-0" aria-hidden />
        <button
          type="button"
          onClick={() => selectKit(kit)}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1 pr-1 text-left text-xs font-medium text-[var(--ink)]"
          title={kit.name}
        >
          <TypeGlyph kind="kit" />
          <span className="min-w-0 truncate">{kit.name}</span>
        </button>
      </div>
    </div>
  );
}

/** Всё, что нужно рекурсивному дереву разделов. */
export type CatalogTreeModel = Pick<
  CatalogRowProps,
  | "categories"
  | "selectedKitId"
  | "renamingId"
  | "renameValue"
  | "dragging"
  | "dropTargetId"
  | "dropZone"
  | "foldersUnlocked"
  | "selectFolder"
  | "selectKit"
  | "openItemEditor"
  | "setRenameValue"
  | "setRenamingId"
  | "renameCategory"
  | "endDrag"
  | "startFolderDrag"
  | "onCategoryDragOver"
  | "onCategoryDragLeave"
  | "onCategoryDrop"
> & {
  byParent: Map<string | null, Category[]>;
  itemsByCat: Record<string, Item[]>;
  kitsByCat: Record<string, CatalogKit[]>;
  expanded: Set<string>;
  selectedPath: string;
  selectedItemId: string | null;
  toggleExpand: (path: string, e: MouseEvent) => void;
  startRename: (cat: Category, e?: MouseEvent) => void;
};

export function CatalogTreeFolderNode({
  cat,
  depth,
  isLast = true,
  isFirst = true,
  ancestorContinue = [],
  tree,
}: Partial<NodePlacement> & {
  cat: Category;
  depth: number;
  tree: CatalogTreeModel;
}) {
  const {
    byParent,
    itemsByCat,
    kitsByCat,
    expanded,
    selectedPath,
    selectedItemId,
    selectedKitId,
    renamingId,
    renameValue,
    dropTargetId,
    dragging,
    dropZone,
    categories,
    foldersUnlocked,
    toggleExpand,
    setRenameValue,
    renameCategory,
    setRenamingId,
    startFolderDrag,
    endDrag,
    onCategoryDragOver,
    onCategoryDragLeave,
    onCategoryDrop,
    selectFolder,
    startRename,
    selectKit,
    openItemEditor,
  } = tree;
  const kids = byParent.get(cat.id) ?? [];
  const catItems = itemsByCat[cat.id];
  const catKits = kitsByCat[cat.id];
  const isOpen = expanded.has(cat.path);
  const isSelected =
    selectedPath === cat.path && !selectedItemId && !selectedKitId;
  const isRenaming = renamingId === cat.id;
  const isDropTarget = dropTargetId === cat.id && dragging != null;
  const isSameCategory =
    dragging != null &&
    dragging.kind !== "folder" &&
    dragging.categoryId === cat.id;
  const folderBlocked =
    dragging?.kind === "folder" &&
    isFolderDropBlocked(categories, dragging.categoryIds, cat, dropZone);
  const draggingFolder =
    dragging?.kind === "folder" && dragging.categoryIds.includes(cat.id);
  const kitCount = cat._count.kits ?? 0;
  const canExpand =
    kids.length > 0 || cat._count.items > 0 || kitCount > 0;
  const nested = [
    ...kids.map((child) => ({ kind: "folder" as const, child })),
    ...(catItems ?? []).map((item) => ({ kind: "item" as const, item })),
    ...(catKits ?? []).map((kit) => ({ kind: "kit" as const, kit })),
  ];

  return (
    <div className="relative">
      <TreeConnectors
        depth={depth}
        isLast={isLast}
        isFirst={isFirst}
        ancestorContinue={ancestorContinue}
      />
      <div
        onDragOver={(e) => onCategoryDragOver(e, cat)}
        onDragLeave={(e) => onCategoryDragLeave(e, cat.id)}
        onDrop={(e) => void onCategoryDrop(e, cat)}
        className={`group relative z-[1] flex items-center gap-0.5 rounded-md transition-colors ${
          foldersUnlocked && !isRenaming ? "cursor-grab active:cursor-grabbing" : ""
        } ${draggingFolder ? "opacity-40" : ""} ${
          isDropTarget && folderBlocked
            ? "bg-[var(--selected)] opacity-60"
            : isDropTarget && dragging?.kind === "folder" && dropZone === "before"
              ? "shadow-[inset_0_2px_0_0_var(--accent)]"
              : isDropTarget && dragging?.kind === "folder" && dropZone === "after"
                ? "shadow-[inset_0_-2px_0_0_var(--accent)]"
                : isDropTarget && !isSameCategory
                  ? "bg-[var(--accent)]/15 ring-2 ring-[var(--accent)] ring-inset"
                  : isDropTarget && isSameCategory
                    ? "bg-[var(--selected)] opacity-60"
                    : isSelected
                      ? "bg-[var(--selected)]"
                      : "hover:bg-[var(--header-hover)]"
        }`}
        style={{ paddingLeft: depth * TREE_INDENT }}
      >
        <button
          type="button"
          className="flex h-9 w-9 shrink-0 items-center justify-center text-caption text-[var(--muted)] md:h-6 md:w-5"
          onClick={(e) => (canExpand ? toggleExpand(cat.path, e) : undefined)}
          aria-label={isOpen ? "Свернуть" : "Развернуть"}
        >
          {canExpand ? (
            isOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />
          ) : null}
        </button>
        <TypeGlyph kind="folder" open={isOpen} />

        {isRenaming ? (
          <input
            className="field my-0.5 min-w-0 flex-1 py-0.5 text-sm"
            value={renameValue}
            autoFocus
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={() => void renameCategory(cat)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void renameCategory(cat);
              }
              if (e.key === "Escape") setRenamingId(null);
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <button
            type="button"
            draggable={foldersUnlocked}
            onDragStart={(e) => {
              e.stopPropagation();
              startFolderDrag(e, cat);
            }}
            onDragEnd={endDrag}
            onDragOver={(e) => onCategoryDragOver(e, cat)}
            onDragLeave={(e) => onCategoryDragLeave(e, cat.id)}
            onDrop={(e) => void onCategoryDrop(e, cat)}
            onClick={() => selectFolder(cat.path)}
            title={foldersUnlocked ? "Перетащите раздел" : undefined}
            className={`min-w-0 flex-1 truncate py-1.5 text-left font-semibold text-[var(--ink)] ${
              depth >= 2 ? "text-xs" : "text-sm"
            } ${foldersUnlocked ? "cursor-grab active:cursor-grabbing" : ""}`}
          >
            {cat.name}
          </button>
        )}

        {!isRenaming && (
          <div
            className={`flex shrink-0 gap-0.5 pr-1 ${
              isSelected || isDropTarget
                ? "opacity-100"
                : "opacity-0 group-hover:opacity-100"
            }`}
          >
            <button
              type="button"
              title="Переименовать"
              className="rounded px-1 text-xs text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]"
              onClick={(e) => startRename(cat, e)}
            >
              ✎
            </button>
          </div>
        )}
      </div>
      {canExpand && isOpen && (
        <div className="relative">
          {depth > 0 && !isLast ? (
            <span
              className="catalog-tree-guide"
              style={{
                left: (depth - 1) * TREE_INDENT + GUIDE_X,
                top: 0,
                bottom: 0,
                width: 1,
              }}
              aria-hidden
            />
          ) : null}
          {nested.map((node, i) => {
            const last = i === nested.length - 1;
            const first = i === 0;
            const cont = [...ancestorContinue, depth === 0 ? false : !isLast];
            if (node.kind === "folder") {
              return (
                <CatalogTreeFolderNode
                  key={node.child.id}
                  cat={node.child}
                  depth={depth + 1}
                  isLast={last}
                  isFirst={first}
                  ancestorContinue={cont}
                  tree={tree}
                />
              );
            }
            if (node.kind === "kit") {
              return (
                <CatalogTreeKitNode
                  key={`kit-${node.kit.id}`}
                  kit={node.kit}
                  depth={depth + 1}
                  isLast={last}
                  isFirst={first}
                  ancestorContinue={cont}
                  selectedKitId={selectedKitId}
                  selectKit={selectKit}
                />
              );
            }
            return (
                <CatalogTreeItemNode
                  key={`item-${node.item.id}`}
                  item={node.item}
                  depth={depth + 1}
                  isLast={last}
                  isFirst={first}
                  ancestorContinue={cont}
                  selectedItemId={selectedItemId}
                  openItemEditor={openItemEditor}
                />
              );
          })}
          {isOpen &&
          ((cat._count.items > 0 && catItems === undefined) ||
            ((cat._count.kits ?? 0) > 0 && catKits === undefined)) ? (
            <p
              className="py-0.5 text-caption text-[var(--muted)]"
              style={{ paddingLeft: (depth + 1) * TREE_INDENT }}
            >
              Загрузка…
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * Одно дерево на два места: колонка слева на десктопе и выдвижной ящик
 * на телефоне. В ящике список занимает всю высоту, в колонке — ограничен.
 */
export function CatalogTreePane({
  variant,
  tree,
  roots,
  q,
  setQ,
  selectedLabel,
  rowCount,
  onRootDragOver,
  onRootDrop,
}: {
  variant: "desktop" | "drawer";
  tree: CatalogTreeModel;
  roots: Category[];
  q: string;
  setQ: (q: string) => void;
  selectedLabel: string;
  rowCount: number;
  onRootDragOver: (e: DragEvent) => void;
  onRootDrop: (e: DragEvent) => Promise<void>;
}) {
  const {
    dragging,
    dropTargetId,
    selectedPath,
    selectedItemId,
    selectedKitId,
    selectFolder,
    onCategoryDragLeave,
  } = tree;
  return (
    <>
      {dragging && (
        <p className="mx-3 mt-2 rounded-md bg-[var(--accent)]/10 px-2 py-1.5 text-xs text-[var(--accent)]">
          {dragging.kind === "folder"
            ? `«${dragging.name}»: середина раздела — внутрь, край — рядом`
            : `Отпустите на раздел, чтобы переместить «${dragging.name}»`}
        </p>
      )}
      <div className="border-b border-[var(--line)] px-3 py-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Поиск"
          className="field min-w-0 w-full py-1.5 text-sm"
          autoComplete="off"
        />
        <p className="mt-1 text-caption text-[var(--muted)]">
          {selectedLabel} · {rowCount} поз.
        </p>
      </div>
      <button
        type="button"
        onClick={() => selectFolder("")}
        onDragOver={onRootDragOver}
        onDragLeave={(e) => onCategoryDragLeave(e, "root")}
        onDrop={(e) => void onRootDrop(e)}
        className={`mx-2 mt-2 rounded-md px-2 py-1.5 text-left text-sm ${
          dropTargetId === "root" && dragging?.kind === "folder"
            ? "bg-[var(--accent)]/15 ring-2 ring-inset ring-[var(--accent)]"
            : !selectedPath && !selectedItemId && !selectedKitId
              ? "bg-[var(--selected)]"
              : "hover:bg-[var(--header-hover)]"
        }`}
      >
        Все разделы
      </button>
      <div
        className={`catalog-tree flex-1 overflow-y-auto px-2 pb-2 text-sm ${
          variant === "desktop" ? "max-h-[60vh]" : "min-h-0"
        }`}
      >
        {roots.map((root, i) => (
          <CatalogTreeFolderNode
            key={root.id}
            cat={root}
            depth={0}
            isLast={i === roots.length - 1}
            isFirst={i === 0}
            ancestorContinue={[]}
            tree={tree}
          />
        ))}
      </div>
    </>
  );
}

/** Телефон: дерево разделов в выдвижном ящике слева. */
export function CatalogTreeDrawer({
  open,
  onClose,
  ...paneProps
}: Omit<Parameters<typeof CatalogTreePane>[0], "variant"> & {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      labelledBy="catalog-tree-sheet"
      side="left"
    >
      <div className="flex min-h-0 flex-col">
        <div className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3">
          <h2
            id="catalog-tree-sheet"
            className="min-w-0 flex-1 truncate text-title font-medium"
          >
            Разделы
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="tap-target -mr-1 rounded-md px-3 text-sm text-[var(--accent)]"
          >
            Готово
          </button>
        </div>
        <CatalogTreePane variant="drawer" {...paneProps} />
      </div>
    </SideDrawer>
  );
}
