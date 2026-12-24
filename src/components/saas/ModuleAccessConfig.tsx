import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CheckSquare,
  Square,
  Search,
  Maximize2,
  Minimize2,
  Layers,
  X
} from 'lucide-react';
import {
  ErpMenuCategoryDef,
  ErpMenuItemDef,
  getCategorySelectionState
} from '../../../shared/erpMenuCatalog';

interface IndeterminateCheckboxProps {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  ariaLabel: string;
  id?: string;
}

const IndeterminateCheckbox: React.FC<IndeterminateCheckboxProps> = ({
  checked,
  indeterminate,
  onChange,
  ariaLabel,
  id
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={inputRef}
      id={id}
      type="checkbox"
      checked={checked}
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={ariaLabel}
      onChange={(e) => {
        e.stopPropagation();
        onChange();
      }}
      onClick={(e) => e.stopPropagation()}
      className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#18988E] accent-[#18988E] focus:ring-2 focus:ring-[#18988E]/30 cursor-pointer"
    />
  );
};

const TIER_BADGE_CLASSES: Record<string, string> = {
  Starter: 'bg-slate-100 text-slate-600 border-slate-200',
  Growth: 'bg-[#18988E]/10 text-[#0f6d65] border-[#18988E]/25',
  Professional: 'bg-[#F8A41F]/15 text-[#9a5c00] border-[#F8A41F]/35',
  Enterprise: 'bg-[#0C1931]/10 text-[#0C1931] border-[#0C1931]/20'
};

export interface ModuleAccessConfigProps {
  catalog: readonly ErpMenuCategoryDef[];
  selectedKeys: string[];
  onChange: (nextKeys: string[]) => void;
}

export const ModuleAccessConfig: React.FC<ModuleAccessConfigProps> = ({
  catalog,
  selectedKeys,
  onChange
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    if (catalog.length > 0) initial.add(catalog[0].id);
    if (catalog.some((c) => c.id === 'crm')) initial.add('crm');
    if (catalog.some((c) => c.id === 'sales_purchase')) initial.add('sales_purchase');
    return initial;
  });

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);

  const allKeys = useMemo(
    () => catalog.flatMap((cat) => cat.children.map((item) => item.key)),
    [catalog]
  );

  const totalCategories = catalog.length;
  const activeCategories = useMemo(
    () =>
      catalog.filter((cat) => cat.children.some((child) => selectedSet.has(child.key))).length,
    [catalog, selectedSet]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCatalog = useMemo(() => {
    if (!normalizedQuery) return catalog.map((category) => ({ category, items: category.children }));
    return catalog
      .map((category) => {
        const categoryMatches =
          category.label.toLowerCase().includes(normalizedQuery) ||
          category.description.toLowerCase().includes(normalizedQuery);
        if (categoryMatches) {
          return { category, items: category.children };
        }
        const matchedItems = category.children.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedQuery) ||
            item.description.toLowerCase().includes(normalizedQuery) ||
            (item.subGroup || '').toLowerCase().includes(normalizedQuery) ||
            item.key.toLowerCase().includes(normalizedQuery)
        );
        return { category, items: matchedItems };
      })
      .filter((entry) => entry.items.length > 0);
  }, [catalog, normalizedQuery]);

  const handleToggleExpand = (categoryId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedIds(new Set(catalog.map((cat) => cat.id)));
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  const handleSelectAll = () => {
    onChange(Array.from(new Set(allKeys)));
  };

  const handleDeselectAll = () => {
    onChange([]);
  };

  const handleToggleCategory = (category: ErpMenuCategoryDef) => {
    const { state } = getCategorySelectionState(category, selectedSet);
    const next = new Set(selectedKeys);
    if (state === 'all') {
      for (const child of category.children) next.delete(child.key);
    } else {
      for (const child of category.children) next.add(child.key);
    }
    onChange(Array.from(next));
  };

  const handleToggleItem = (key: string) => {
    const next = new Set(selectedKeys);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onChange(Array.from(next));
  };

  const renderSubmenuRow = (item: ErpMenuItemDef) => {
    const checked = selectedSet.has(item.key);
    const inputId = `pkg-menu-item-${item.key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    return (
      <label
        key={item.key}
        htmlFor={inputId}
        className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border transition-colors cursor-pointer select-none ${
          checked
            ? 'bg-[#18988E]/[0.06] border-[#18988E]/30 hover:border-[#18988E]/50'
            : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/70'
        }`}
      >
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          onChange={() => handleToggleItem(item.key)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#18988E] accent-[#18988E] focus:ring-2 focus:ring-[#18988E]/30 cursor-pointer"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className={`text-xs font-bold leading-snug ${checked ? 'text-[#0C1931]' : 'text-slate-700'}`}>
              {item.label}
            </span>
            {item.minTier && (
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  TIER_BADGE_CLASSES[item.minTier] || TIER_BADGE_CLASSES.Starter
                }`}
              >
                {item.minTier}
              </span>
            )}
          </div>
          {item.description && (
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{item.description}</p>
          )}
        </div>
      </label>
    );
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden">
      {/* Header & Bulk Actions */}
      <div className="bg-white border-b border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-[#0C1931] text-white shrink-0">
              <Layers className="w-4 h-4 text-[#F8A41F]" />
            </div>
            <div>
              <h4 className="text-sm font-black text-[#0C1931]">
                Module &amp; Submenu Access Configuration
              </h4>
              <p className="text-[11px] text-slate-500">
                Choose the exact ERP modules and submenus included in this subscription package.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-[#0C1931]/5 border border-[#0C1931]/10 text-[#0C1931] tabular-nums">
              {activeCategories}/{totalCategories} modules
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#18988E]/10 border border-[#18988E]/25 text-[#0f6d65] tabular-nums">
              {selectedKeys.length}/{allKeys.length} submenus enabled
            </span>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search modules or submenus..."
              className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#EE6927]/30 focus:border-[#EE6927]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear module search"
                className="p-1 text-slate-400 hover:text-slate-600 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Bulk Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSelectAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#18988E]/10 hover:bg-[#18988E]/20 text-[#0f6d65] border border-[#18988E]/25 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Select All</span>
            </button>
            <button
              type="button"
              onClick={handleDeselectAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Deselect All</span>
            </button>
            <span className="hidden sm:inline-block h-4 w-px bg-slate-200 mx-0.5" />
            <button
              type="button"
              onClick={handleExpandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expand All</span>
            </button>
            <button
              type="button"
              onClick={handleCollapseAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <Minimize2 className="w-3 h-3" />
              <span>Collapse All</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Category List */}
      <div className="p-3 space-y-2.5 max-h-[420px] overflow-y-auto">
        {filteredCatalog.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center">
            <p className="text-xs font-semibold text-slate-600">
              No modules or submenus match &ldquo;{searchQuery}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-2 text-xs font-bold text-[#EE6927] hover:underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        ) : (
          filteredCatalog.map(({ category, items }) => {
            const { state, selectedCount, totalCount } = getCategorySelectionState(category, selectedSet);
            const isExpanded = Boolean(normalizedQuery) || expandedIds.has(category.id);

            const hasSubGroups = items.some((item) => Boolean(item.subGroup));
            const groupedItems = hasSubGroups
              ? Array.from(
                  items.reduce((acc, item) => {
                    const key = item.subGroup || 'General';
                    const list = acc.get(key) || [];
                    list.push(item);
                    acc.set(key, list);
                    return acc;
                  }, new Map<string, ErpMenuItemDef[]>())
                )
              : [];

            return (
              <div
                key={category.id}
                className={`rounded-xl border transition-colors overflow-hidden bg-white ${
                  state === 'all'
                    ? 'border-[#18988E]/35 shadow-2xs'
                    : state === 'partial'
                    ? 'border-[#F8A41F]/50 shadow-2xs'
                    : 'border-slate-200/90'
                }`}
              >
                {/* Category Header Row */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleToggleExpand(category.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleToggleExpand(category.id);
                    }
                  }}
                  aria-expanded={isExpanded}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer select-none transition-colors ${
                    state === 'all'
                      ? 'bg-[#18988E]/[0.06] hover:bg-[#18988E]/[0.1]'
                      : state === 'partial'
                      ? 'bg-[#F8A41F]/[0.08] hover:bg-[#F8A41F]/[0.13]'
                      : 'bg-slate-50/70 hover:bg-slate-100/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="text-slate-400 shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-[#0C1931]" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>
                    <IndeterminateCheckbox
                      id={`pkg-cat-${category.id}`}
                      checked={state === 'all'}
                      indeterminate={state === 'partial'}
                      onChange={() => handleToggleCategory(category)}
                      ariaLabel={`Toggle all submenus in ${category.label}`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black text-[#0C1931] truncate">
                          {category.label}
                        </span>
                        {state === 'partial' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F8A41F]/20 text-[#8a5200] border border-[#F8A41F]/40">
                            Partial
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                        {category.description}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-lg border tabular-nums ${
                      state === 'all'
                        ? 'bg-[#18988E]/15 text-[#0f6d65] border-[#18988E]/30'
                        : state === 'partial'
                        ? 'bg-[#F8A41F]/20 text-[#8a5200] border-[#F8A41F]/40'
                        : 'bg-white text-slate-500 border-slate-200'
                    }`}
                  >
                    {selectedCount} / {totalCount}
                  </span>
                </div>

                {/* Category Children */}
                {isExpanded && (
                  <div className="p-3 border-t border-slate-100 bg-white">
                    {hasSubGroups ? (
                      <div className="space-y-3">
                        {groupedItems.map(([groupName, groupChildren]) => (
                          <div key={groupName} className="space-y-1.5">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                {groupName}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                                {groupChildren.filter((i) => selectedSet.has(i.key)).length}/{groupChildren.length}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {groupChildren.map(renderSubmenuRow)}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {items.map(renderSubmenuRow)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {selectedKeys.length === 0 && (
        <div className="px-4 py-2.5 bg-rose-50 border-t border-rose-200 text-[11px] font-bold text-rose-700">
          Select at least one ERP submenu before saving this package.
        </div>
      )}
    </div>
  );
};
