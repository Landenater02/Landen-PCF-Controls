import * as React from "react";
import {
  EmailBlock,
  EmailBlockType,
  EmailColumn,
  EmailDesignSettings,
  EmailRow,
  LandenEmailDesign,
  RichTextDocument,
} from "../../core/ast/types";
import {
  addBlockToDesign,
  createDefaultEmailDesign,
  createEmailBlock,
  createEmailColumn,
  createEmailElementId,
  createEmailRow,
  normalizeLandenEmailDesign,
  BlockDrag,
  PaletteBlockDrag,
  CanvasBlockDrag,
  beginBlockDragSession,
  endBlockDragSession,
  hasBlockDrag,
  readBlockDrag,
  blockDropEffect,
} from "../../core";
import {
  getActiveDynamicValueDrag,
  hasDynamicValueDragData,
  readDynamicValueDrag,
} from "../../core/tokens/dynamicValueDrag";
import { DynamicContentDefinition } from "../../types";
import { BuildPalette } from "../palette/BuildPalette";
import { CanvasRow } from "./CanvasRow";
import { CanvasColumn } from "./CanvasColumn";
import { CanvasBlockWrapper } from "./CanvasBlockWrapper";
import { InsertionDropIndicator } from "./InsertionDropIndicator";
import { ParagraphBlockView } from "../blocks/ParagraphBlockView";
import { HeadingBlockView } from "../blocks/HeadingBlockView";
import { ButtonBlockView } from "../blocks/ButtonBlockView";
import { ImageBlockView } from "../blocks/ImageBlockView";
import { DividerBlockView } from "../blocks/DividerBlockView";
import { SpacerBlockView } from "../blocks/SpacerBlockView";
import { HtmlBlockView } from "../blocks/HtmlBlockView";
import { InspectorPanel } from "../inspector/InspectorPanel";
import { ErrorBoundary } from "../common/ErrorBoundary";
import { TiptapFormattingToolbar, TiptapTokenEditorHandle } from "../richText/TiptapTokenEditor";

export interface EmailBodyEditorProps {
  design: LandenEmailDesign;
  definitions: DynamicContentDefinition[];
  disabled: boolean;
  onChange: (design: LandenEmailDesign) => void;
  sidePanel?: React.ReactNode;
}

export interface EmailBodyEditorHandle {
  insertDynamic: (definition: DynamicContentDefinition) => boolean;
}

export const EmailBodyEditor = React.forwardRef<EmailBodyEditorHandle, EmailBodyEditorProps>((
  { design, definitions, disabled, onChange, sidePanel },
  ref,
) => {
  const normalized = React.useMemo(() => normalizeLandenEmailDesign(design, definitions), [design, definitions]);
  const [selectedBlockId, setSelectedBlockId] = React.useState<string>();
  const [selectedColumnId, setSelectedColumnId] = React.useState<string>();
  const [activeInsertion, setActiveInsertion] = React.useState<string>();
  const [dynamicDropColumnId, setDynamicDropColumnId] = React.useState<string>();
  const [leftPanelOpen, setLeftPanelOpen] = React.useState<boolean>(true);
  const [rightPanelOpen, setRightPanelOpen] = React.useState<boolean>(true);

  // Drag and drop state
  const [activeBlockDrag, setActiveBlockDrag] = React.useState<BlockDrag>();
  const activeBlockDragRef = React.useRef<BlockDrag>();
  const [draggingBlockId, setDraggingBlockId] = React.useState<string>();
  const suppressPaletteClickRef = React.useRef(false);

  const activeEditorRef = React.useRef<TiptapTokenEditorHandle | null>(null);
  const activeEditorKeyRef = React.useRef<string>();
  const richEditorsRef = React.useRef(new Map<string, TiptapTokenEditorHandle>());

  React.useImperativeHandle(ref, () => ({
    insertDynamic(definition: DynamicContentDefinition): boolean {
      if (activeEditorRef.current) {
        return activeEditorRef.current.insertDynamic(definition);
      }
      return false;
    },
  }));

  // Block and structural mutations
  const updateDesign = (updater: (current: LandenEmailDesign) => LandenEmailDesign): void => {
    const updated = updater(normalized);
    onChange(updated);
  };

  const handleAddBlock = (type: EmailBlockType): void => {
    if (suppressPaletteClickRef.current) return;
    const newBlock = createEmailBlock(type, {}, definitions);
    updateDesign((current) => {
      const rows = [...current.rows];
      if (rows.length === 0) rows.push(createEmailRow(1));
      
      // If a column is selected, add to that column; otherwise add to the last column
      if (selectedColumnId) {
        let inserted = false;
        const updatedRows = rows.map((r) => ({
          ...r,
          columns: r.columns.map((c) => {
            if (c.id === selectedColumnId) {
              inserted = true;
              return { ...c, blocks: [...c.blocks, newBlock] };
            }
            return c;
          }),
        }));
        if (inserted) return { ...current, rows: updatedRows };
      }

      const targetRow = rows[rows.length - 1];
      const targetColumn = targetRow.columns[targetRow.columns.length - 1];
      targetColumn.blocks.push(newBlock);
      return { ...current, rows };
    });
    setSelectedBlockId(newBlock.id);
    setRightPanelOpen(true);
  };

  const handleAddRow = (columnCount: number): void => {
    const newRow = createEmailRow(columnCount);
    updateDesign((current) => ({
      ...current,
      rows: [...current.rows, newRow],
    }));
  };

  const handleUpdateBlock = (updated: EmailBlock): void => {
    updateDesign((current) => ({
      ...current,
      rows: current.rows.map((row) => ({
        ...row,
        columns: row.columns.map((col) => ({
          ...col,
          blocks: col.blocks.map((b) => b.id === updated.id ? updated : b),
        })),
      })),
    }));
  };

  const handleDuplicateBlock = (block: EmailBlock): void => {
    const cloned = createEmailBlock(block.type, { ...(block as any), id: createEmailElementId(block.type) }, definitions);
    updateDesign((current) => ({
      ...current,
      rows: current.rows.map((row) => ({
        ...row,
        columns: row.columns.map((col) => {
          const idx = col.blocks.findIndex((b) => b.id === block.id);
          if (idx < 0) return col;
          const blocks = [...col.blocks];
          blocks.splice(idx + 1, 0, cloned);
          return { ...col, blocks };
        }),
      })),
    }));
    setSelectedBlockId(cloned.id);
  };

  const handleDeleteBlock = (blockId: string): void => {
    updateDesign((current) => ({
      ...current,
      rows: current.rows.map((row) => ({
        ...row,
        columns: row.columns.map((col) => ({
          ...col,
          blocks: col.blocks.filter((b) => b.id !== blockId),
        })),
      })),
    }));
    if (selectedBlockId === blockId) setSelectedBlockId(undefined);
  };

  const handleMoveBlock = (rowId: string, colId: string, blockId: string, offset: -1 | 1): void => {
    updateDesign((current) => ({
      ...current,
      rows: current.rows.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          columns: row.columns.map((col) => {
            if (col.id !== colId) return col;
            const idx = col.blocks.findIndex((b) => b.id === blockId);
            if (idx < 0) return col;
            const targetIdx = idx + offset;
            if (targetIdx < 0 || targetIdx >= col.blocks.length) return col;
            const blocks = [...col.blocks];
            const [moved] = blocks.splice(idx, 1);
            blocks.splice(targetIdx, 0, moved);
            return { ...col, blocks };
          }),
        };
      }),
    }));
  };

  // Drag and drop handlers
  const handlePaletteDragStart = (
    event: React.DragEvent<HTMLButtonElement>,
    type: EmailBlockType,
    label: string,
  ): void => {
    const drag: PaletteBlockDrag = { source: "palette", type };
    activeBlockDragRef.current = drag;
    setActiveBlockDrag(drag);
    suppressPaletteClickRef.current = true;
    beginBlockDragSession(event.dataTransfer, drag, label);
  };

  const handlePaletteDragEnd = (): void => {
    activeBlockDragRef.current = undefined;
    setActiveBlockDrag(undefined);
    setActiveInsertion(undefined);
    endBlockDragSession();
    window.setTimeout(() => {
      suppressPaletteClickRef.current = false;
    }, 250);
  };

  const handleCanvasBlockDragStart = (
    event: React.DragEvent<HTMLButtonElement>,
    block: EmailBlock,
    rowId: string,
    columnId: string,
    index: number,
  ): void => {
    const drag: CanvasBlockDrag = {
      source: "canvas",
      blockId: block.id,
      rowId,
      columnId,
      index,
      type: block.type,
    };
    activeBlockDragRef.current = drag;
    setActiveBlockDrag(drag);
    setDraggingBlockId(block.id);
    const blockTypeLabel = block.type === "html" ? "HTML" : block.type.charAt(0).toUpperCase() + block.type.slice(1);
    beginBlockDragSession(event.dataTransfer, drag, `${blockTypeLabel} block`);
  };

  const handleCanvasBlockDragEnd = (): void => {
    activeBlockDragRef.current = undefined;
    setActiveBlockDrag(undefined);
    setDraggingBlockId(undefined);
    setActiveInsertion(undefined);
    endBlockDragSession();
  };

  const handleInsertBlock = (
    drag: BlockDrag,
    targetRowId: string,
    targetColumnId: string,
    targetIndex: number,
  ): void => {
    if (disabled) return;

    if (drag.source === "palette") {
      const newBlock = createEmailBlock(drag.type, {}, definitions);
      updateDesign((current) => ({
        ...current,
        rows: current.rows.map((row) => {
          if (row.id !== targetRowId) return row;
          return {
            ...row,
            columns: row.columns.map((col) => {
              if (col.id !== targetColumnId) return col;
              const blocks = [...col.blocks];
              const insertAt = Math.max(0, Math.min(blocks.length, targetIndex));
              blocks.splice(insertAt, 0, newBlock);
              return { ...col, blocks };
            }),
          };
        }),
      }));
      setSelectedBlockId(newBlock.id);
      setSelectedColumnId(targetColumnId);
      setRightPanelOpen(true);
      return;
    }

    if (drag.source === "canvas") {
      updateDesign((current) => {
        let movingBlock: EmailBlock | undefined;
        // 1. Remove block from its current location
        const rowsWithoutBlock = current.rows.map((row) => ({
          ...row,
          columns: row.columns.map((col) => {
            const found = col.blocks.find((b) => b.id === drag.blockId);
            if (found) movingBlock = found;
            return {
              ...col,
              blocks: col.blocks.filter((b) => b.id !== drag.blockId),
            };
          }),
        }));

        if (!movingBlock) return current;

        // 2. Insert into target location
        return {
          ...current,
          rows: rowsWithoutBlock.map((row) => {
            if (row.id !== targetRowId) return row;
            return {
              ...row,
              columns: row.columns.map((col) => {
                if (col.id !== targetColumnId) return col;
                const blocks = [...col.blocks];
                let insertAt = targetIndex;
                if (drag.rowId === targetRowId && drag.columnId === targetColumnId && drag.index < targetIndex) {
                  insertAt -= 1;
                }
                insertAt = Math.max(0, Math.min(blocks.length, insertAt));
                blocks.splice(insertAt, 0, movingBlock!);
                return { ...col, blocks };
              }),
            };
          }),
        };
      });
      setSelectedBlockId(drag.blockId);
      setSelectedColumnId(targetColumnId);
    }
  };

  const handleColumnDrop = (
    event: React.DragEvent<HTMLDivElement>,
    rowId: string,
    columnId: string,
  ): void => {
    if (disabled) return;
    const blockDrag = readBlockDrag(event.dataTransfer) ?? activeBlockDragRef.current;
    if (blockDrag) {
      event.preventDefault();
      event.stopPropagation();
      handleInsertBlock(blockDrag, rowId, columnId, 0);
      return;
    }

    const dynamicDrag = readDynamicValueDrag(event) ?? getActiveDynamicValueDrag();
    if (dynamicDrag) {
      event.preventDefault();
      event.stopPropagation();
      const definition = definitions.find((d) => d.key.toLowerCase() === dynamicDrag.key.toLowerCase());
      if (definition) {
        const newBlock = definition.kind === "image"
          ? createEmailBlock("image", { src: `{{${definition.key}}}`, alt: definition.displayName }, definitions)
          : createEmailBlock("paragraph", {
              content: {
                type: "doc",
                content: [{
                  type: "paragraph",
                  content: [{
                    type: "dynamicToken",
                    attrs: {
                      key: definition.key,
                      label: definition.displayName,
                      path: definition.sourcePath,
                    },
                  }],
                }],
              },
            }, definitions);

        updateDesign((current) => ({
          ...current,
          rows: current.rows.map((row) => {
            if (row.id !== rowId) return row;
            return {
              ...row,
              columns: row.columns.map((col) => {
                if (col.id !== columnId) return col;
                return { ...col, blocks: [...col.blocks, newBlock] };
              }),
            };
          }),
        }));
        setSelectedBlockId(newBlock.id);
        setSelectedColumnId(columnId);
      }
    }
  };

  // Row mutations
  const handleMoveRow = (rowId: string, offset: -1 | 1): void => {
    updateDesign((current) => {
      const idx = current.rows.findIndex((r) => r.id === rowId);
      if (idx < 0) return current;
      const targetIdx = idx + offset;
      if (targetIdx < 0 || targetIdx >= current.rows.length) return current;
      const rows = [...current.rows];
      const [moved] = rows.splice(idx, 1);
      rows.splice(targetIdx, 0, moved);
      return { ...current, rows };
    });
  };

  const handleDuplicateRow = (row: EmailRow): void => {
    const cloned: EmailRow = {
      ...row,
      id: createEmailElementId("row"),
      columns: row.columns.map((c) => ({
        ...c,
        id: createEmailElementId("column"),
        blocks: c.blocks.map((b) => createEmailBlock(b.type, { ...(b as any), id: createEmailElementId(b.type) }, definitions)),
      })),
    };
    updateDesign((current) => {
      const idx = current.rows.findIndex((r) => r.id === row.id);
      const rows = [...current.rows];
      rows.splice(idx + 1, 0, cloned);
      return { ...current, rows };
    });
  };

  const handleDeleteRow = (rowId: string): void => {
    updateDesign((current) => {
      const rows = current.rows.filter((r) => r.id !== rowId);
      return { ...current, rows: rows.length > 0 ? rows : [createEmailRow(1)] };
    });
  };

  // Find selected element
  let selectedBlock: EmailBlock | undefined;
  let selectedRow: EmailRow | undefined;
  let selectedColumn: EmailColumn | undefined;

  for (const row of normalized.rows) {
    for (const col of row.columns) {
      if (col.id === selectedColumnId) {
        selectedColumn = col;
        selectedRow = row;
      }
      for (const b of col.blocks) {
        if (b.id === selectedBlockId) {
          selectedBlock = b;
          selectedColumn = col;
          selectedRow = row;
        }
      }
    }
  }

  const activeEditor = activeEditorRef.current?.getEditor() ?? null;
  const layoutClasses = [
    "landen-email-body-editor",
    disabled ? "is-disabled" : "",
    !leftPanelOpen ? "is-left-collapsed" : "",
    !rightPanelOpen ? "is-right-collapsed" : "",
    activeBlockDrag ? "is-block-dragging" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={layoutClasses}>
      {leftPanelOpen && (
        <ErrorBoundary fallbackTitle="Content tools error">
          <BuildPalette
            disabled={disabled}
            onAddBlock={handleAddBlock}
            onAddRow={handleAddRow}
            onDragStartBlock={handlePaletteDragStart}
            onDragEndBlock={handlePaletteDragEnd}
          />
        </ErrorBoundary>
      )}

      <main
        className="landen-email-body-editor__stage"
        aria-label="Email body canvas"
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest('.landen-email-body-editor__block, .landen-email-body-editor__row-controls, .landen-panel-toggle, button, input, select, textarea, [contenteditable="true"], .landen-tiptap-token-editor__toolbar')) {
            setSelectedBlockId(undefined);
            setSelectedColumnId(undefined);
            activeEditorRef.current = null;
          }
        }}
      >
        <div className="landen-email-body-editor__stage-toolbar">
          <div className="landen-email-body-editor__toolbar-slot is-left">
            <button
              type="button"
              className={`landen-panel-toggle${!leftPanelOpen ? " is-collapsed" : ""}`}
              title={leftPanelOpen ? "Hide Content Tools" : "Show Content Tools"}
              aria-label={leftPanelOpen ? "Hide Content Tools" : "Show Content Tools"}
              onClick={(e) => {
                e.stopPropagation();
                setLeftPanelOpen((prev) => !prev);
              }}
            >
              <span aria-hidden="true">{leftPanelOpen ? "◀" : "▶"}</span>
              <span>Content Tools</span>
            </button>
          </div>

          <div className="landen-email-body-editor__stage-title">
            <strong>Email body</strong>
            <small>{normalized.settings.contentWidth}px delivery width · enlarged authoring canvas</small>
          </div>

          <div className="landen-email-body-editor__toolbar-slot is-right">
            <button
              type="button"
              className={`landen-panel-toggle${!rightPanelOpen ? " is-collapsed" : ""}`}
              title={rightPanelOpen ? "Hide Inspector Panel" : "Show Inspector Panel"}
              aria-label={rightPanelOpen ? "Hide Inspector Panel" : "Show Inspector Panel"}
              onClick={(e) => {
                e.stopPropagation();
                setRightPanelOpen((prev) => !prev);
              }}
            >
              <span>Inspector</span>
              <span aria-hidden="true">{rightPanelOpen ? "▶" : "◀"}</span>
            </button>
          </div>
        </div>

        <div
          className="landen-email-body-editor__canvas"
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (!target.closest('.landen-email-body-editor__block, .landen-email-body-editor__row-controls, .landen-panel-toggle, button, input, select, textarea, [contenteditable="true"], .landen-tiptap-token-editor__toolbar')) {
              setSelectedBlockId(undefined);
              setSelectedColumnId(undefined);
              activeEditorRef.current = null;
            }
          }}
        >
          <div
            className="landen-email-body-editor__canvas-sheet"
            style={{
              width: `${(normalized.settings?.contentWidth || 600) * 1.6}px`,
              maxWidth: "none",
            }}
          >
            {normalized.rows.map((row, rowIndex) => (
              <CanvasRow
                key={row.id}
                row={row}
                rowIndex={rowIndex}
                totalRows={normalized.rows.length}
                contentBackgroundColor={normalized.settings.contentBackgroundColor}
                defaultRowBackgroundColor={normalized.settings.backgroundColor}
                disabled={disabled}
                onMoveUp={() => handleMoveRow(row.id, -1)}
                onMoveDown={() => handleMoveRow(row.id, 1)}
                onDuplicate={() => handleDuplicateRow(row)}
                onDelete={() => handleDeleteRow(row.id)}
              >
                {row.columns.map((column, columnIndex) => (
                  <CanvasColumn
                    key={column.id}
                    column={column}
                    columnIndex={columnIndex}
                    isSelected={selectedColumnId === column.id}
                    isDynamicDropTarget={dynamicDropColumnId === column.id}
                    disabled={disabled}
                    onSelect={() => {
                      setSelectedColumnId(column.id);
                      if (column.blocks.length === 0) setSelectedBlockId(undefined);
                    }}
                    onDragOver={(e) => {
                      if (!disabled && (activeBlockDragRef.current || hasBlockDrag(e.dataTransfer) || hasDynamicValueDragData(e.dataTransfer))) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = blockDropEffect(e.dataTransfer, activeBlockDragRef.current);
                      }
                    }}
                    onDrop={(e) => handleColumnDrop(e, row.id, column.id)}
                  >
                    {/* Top drop indicator in column */}
                    <InsertionDropIndicator
                      key={`${column.id}-ins-0`}
                      active={activeInsertion === `${column.id}:0`}
                      drag={activeBlockDrag}
                      disabled={disabled}
                      onActiveChange={(act) => setActiveInsertion(act ? `${column.id}:0` : undefined)}
                      onInsert={(drag) => handleInsertBlock(drag, row.id, column.id, 0)}
                    />

                    {column.blocks.map((block, blockIndex) => (
                      <React.Fragment key={block.id}>
                        <CanvasBlockWrapper
                          block={block}
                          isSelected={selectedBlockId === block.id}
                          isDragging={draggingBlockId === block.id}
                          disabled={disabled}
                          canMoveUp={blockIndex > 0}
                          canMoveDown={blockIndex < column.blocks.length - 1}
                          onSelect={() => {
                            setSelectedBlockId(block.id);
                            setSelectedColumnId(column.id);
                            setRightPanelOpen(true);
                          }}
                          onMoveUp={() => handleMoveBlock(row.id, column.id, block.id, -1)}
                          onMoveDown={() => handleMoveBlock(row.id, column.id, block.id, 1)}
                          onDuplicate={() => handleDuplicateBlock(block)}
                          onDelete={() => handleDeleteBlock(block.id)}
                          onDragStart={(event) => handleCanvasBlockDragStart(event, block, row.id, column.id, blockIndex)}
                          onDragEnd={handleCanvasBlockDragEnd}
                        >
                          {block.type === "paragraph" && (
                            <ParagraphBlockView
                              block={block}
                              definitions={definitions}
                              disabled={disabled}
                              isSelected={selectedBlockId === block.id}
                              onFocus={() => {
                                setSelectedBlockId(block.id);
                                activeEditorKeyRef.current = block.id;
                                setRightPanelOpen(true);
                              }}
                              onChange={(content) => handleUpdateBlock({ ...block, content, htmlFallback: undefined })}
                              editorRef={(handle) => {
                                if (handle) {
                                  richEditorsRef.current.set(block.id, handle);
                                  if (selectedBlockId === block.id) activeEditorRef.current = handle;
                                } else {
                                  richEditorsRef.current.delete(block.id);
                                }
                              }}
                            />
                          )}

                          {block.type === "heading" && (
                            <HeadingBlockView
                              block={block}
                              definitions={definitions}
                              disabled={disabled}
                              isSelected={selectedBlockId === block.id}
                              onFocus={() => {
                                setSelectedBlockId(block.id);
                                activeEditorKeyRef.current = block.id;
                                setRightPanelOpen(true);
                              }}
                              onChange={(content) => handleUpdateBlock({ ...block, content, htmlFallback: undefined })}
                              editorRef={(handle) => {
                                if (handle) {
                                  richEditorsRef.current.set(block.id, handle);
                                  if (selectedBlockId === block.id) activeEditorRef.current = handle;
                                } else {
                                  richEditorsRef.current.delete(block.id);
                                }
                              }}
                            />
                          )}

                          {block.type === "button" && (
                            <ButtonBlockView
                              block={block}
                              definitions={definitions}
                              disabled={disabled}
                              isSelected={selectedBlockId === block.id}
                              onFocus={() => {
                                setSelectedBlockId(block.id);
                                activeEditorKeyRef.current = block.id;
                                setRightPanelOpen(true);
                              }}
                              onChange={(label) => handleUpdateBlock({ ...block, label, htmlFallback: undefined })}
                              editorRef={(handle) => {
                                if (handle) {
                                  richEditorsRef.current.set(block.id, handle);
                                  if (selectedBlockId === block.id) activeEditorRef.current = handle;
                                } else {
                                  richEditorsRef.current.delete(block.id);
                                }
                              }}
                            />
                          )}

                          {block.type === "image" && (
                            <ImageBlockView
                              block={block}
                              definitions={definitions}
                              disabled={disabled}
                              onSelectBlock={() => {
                                setSelectedBlockId(block.id);
                                setSelectedColumnId(column.id);
                                setRightPanelOpen(true);
                              }}
                            />
                          )}

                          {block.type === "divider" && (
                            <DividerBlockView block={block} />
                          )}

                          {block.type === "spacer" && (
                            <SpacerBlockView block={block} />
                          )}

                          {block.type === "html" && (
                            <HtmlBlockView
                              block={block}
                              onSelectBlock={() => {
                                setSelectedBlockId(block.id);
                                setSelectedColumnId(column.id);
                                setRightPanelOpen(true);
                              }}
                            />
                          )}
                        </CanvasBlockWrapper>

                        {/* Drop indicator after each block */}
                        <InsertionDropIndicator
                          key={`${column.id}-ins-${blockIndex + 1}`}
                          active={activeInsertion === `${column.id}:${blockIndex + 1}`}
                          drag={activeBlockDrag}
                          disabled={disabled}
                          onActiveChange={(act) => setActiveInsertion(act ? `${column.id}:${blockIndex + 1}` : undefined)}
                          onInsert={(drag) => handleInsertBlock(drag, row.id, column.id, blockIndex + 1)}
                        />
                      </React.Fragment>
                    ))}
                  </CanvasColumn>
                ))}
              </CanvasRow>
            ))}
          </div>
        </div>
      </main>

      {rightPanelOpen && (
        <ErrorBoundary fallbackTitle="Inspector panel error">
          <InspectorPanel
            selectedBlock={selectedBlock}
            selectedColumn={selectedColumn}
            selectedRow={selectedRow}
            designSettings={normalized.settings}
            definitions={definitions}
            disabled={disabled}
            dynamicContentTab={sidePanel}
            onUpdateBlock={handleUpdateBlock}
            onUpdateRow={(rowId, updater) => updateDesign((c) => ({
              ...c,
              rows: c.rows.map((r) => r.id === rowId ? updater(r) : r),
            }))}
            onUpdateColumn={(colId, updater) => updateDesign((c) => ({
              ...c,
              rows: c.rows.map((r) => ({
                ...r,
                columns: r.columns.map((col) => col.id === colId ? updater(col) : col),
              })),
            }))}
            onUpdateSettings={(settings) => updateDesign((c) => ({ ...c, settings }))}
          />
        </ErrorBoundary>
      )}
    </div>
  );
});

EmailBodyEditor.displayName = "EmailBodyEditor";
