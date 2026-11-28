'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
    Editor,
    Tldraw,
    TLStore,
    createShapeId,
    createTLStore,
    defaultShapeUtils,
    getSnapshot,
    loadSnapshot,
    toRichText,
} from 'tldraw';
import { ComponentDetailPanel } from './component-detail-panel';
import { ComponentList } from './component-list';
import { ExportProjectButton } from '@/components/projects/export-project-button';
import { getComponentColorScheme, getComponentTypeLabel } from '@/lib/component-colors';
import { ComponentType } from '@/types/architecture';

const DRAG_MIME = 'application/x-synkora-component';

const PALETTE: Array<{ type: ComponentType; tlColor: 'blue' | 'violet' | 'light-green' | 'orange' | 'light-blue' }> = [
    { type: 'service', tlColor: 'blue' },
    { type: 'database', tlColor: 'violet' },
    { type: 'ui', tlColor: 'light-green' },
    { type: 'external', tlColor: 'orange' },
    { type: 'library', tlColor: 'light-blue' },
];

interface CollaborativeCanvasProps {
    canvasId: string;
    projectId: string;
    projectName: string;
}

function componentRecordId(meta: unknown): string | null {
    if (!meta || typeof meta !== 'object') return null;
    const value = (meta as { componentRecordId?: unknown }).componentRecordId;
    return typeof value === 'string' && value.length > 0 ? value : null;
}

export function CollaborativeCanvas({ canvasId, projectId, projectName }: CollaborativeCanvasProps) {
    const [mounted, setMounted] = useState(false);
    const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
    const [store, setStore] = useState<TLStore | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
    const [theme, setTheme] = useState<'light' | 'dark'>('light');
    const [listVersion, setListVersion] = useState(0);
    const [dropError, setDropError] = useState<string | null>(null);
    const editorRef = useRef<Editor | null>(null);
    const boardRef = useRef<HTMLDivElement | null>(null);
    const themeRef = useRef(theme);
    themeRef.current = theme;

    useEffect(() => {
        setMounted(true);
        const root = document.documentElement;
        const syncTheme = () => setTheme(root.classList.contains('dark') ? 'dark' : 'light');
        syncTheme();
        const observer = new MutationObserver(syncTheme);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        let cancelled = false;

        async function initializeCanvas() {
            try {
                const response = await fetch(`/api/canvas/${canvasId}`);
                let initialSnapshot: unknown = null;

                if (response.ok) {
                    const data = await response.json();
                    if (data.state && typeof data.state === 'object' && Object.keys(data.state).length > 0) {
                        initialSnapshot = data.state;
                    }
                }

                const newStore = createTLStore({ shapeUtils: defaultShapeUtils });
                if (initialSnapshot) {
                    try {
                        loadSnapshot(newStore, initialSnapshot as never);
                    } catch (error) {
                        console.error('Saved board could not be restored:', error);
                    }
                }

                if (!cancelled) {
                    setStore(newStore);
                    setIsLoading(false);
                }
            } catch (error) {
                console.error('Error initializing Architecture Map:', error);
                if (!cancelled) {
                    setStore(createTLStore({ shapeUtils: defaultShapeUtils }));
                    setIsLoading(false);
                }
            }
        }

        if (canvasId) {
            initializeCanvas();
        }

        return () => {
            cancelled = true;
        };
    }, [canvasId]);

    useEffect(() => {
        if (!store) return;

        let saveTimeout: ReturnType<typeof setTimeout>;

        const handleChange = () => {
            clearTimeout(saveTimeout);
            setSaveState('saving');
            saveTimeout = setTimeout(async () => {
                try {
                    await fetch(`/api/canvas/${canvasId}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ state: getSnapshot(store) }),
                    });
                    setSaveState('saved');
                } catch (error) {
                    console.error('Error auto-saving Architecture Map:', error);
                    setSaveState('error');
                }
            }, 800);
        };

        const unsubscribe = store.listen(handleChange, { source: 'user', scope: 'document' });

        return () => {
            clearTimeout(saveTimeout);
            unsubscribe();
        };
    }, [store, canvasId]);

    const placeComponent = useCallback(async (type: ComponentType, clientX: number, clientY: number) => {
        const editor = editorRef.current;
        if (!editor) return;

        const paletteItem = PALETTE.find((item) => item.type === type);
        if (!paletteItem) return;

        const pagePoint = editor.screenToPage({ x: clientX, y: clientY });
        const existing = editor.getCurrentPageShapes().filter((shape) => shape.meta?.componentType === type).length;
        const name = `${getComponentTypeLabel(type)} ${existing + 1}`;

        setDropError(null);
        const response = await fetch(`/api/projects/${projectId}/components`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name,
                type,
                position: { x: pagePoint.x, y: pagePoint.y },
            }),
        });

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            setDropError(typeof data.error === 'string' ? data.error : 'Could not add that component');
            return;
        }

        const data = await response.json();
        const recordId = data.component?.id as string | undefined;
        if (!recordId) {
            setDropError('The board saved the component without an id');
            return;
        }

        const shapeId = createShapeId();
        editor.createShape({
            id: shapeId,
            type: 'geo',
            x: pagePoint.x - 110,
            y: pagePoint.y - 40,
            props: {
                geo: 'rectangle',
                w: 220,
                h: 80,
                fill: 'solid',
                color: paletteItem.tlColor,
                richText: toRichText(name),
            },
            meta: {
                componentRecordId: recordId,
                componentType: type,
            },
        });
        editor.select(shapeId);
        setSelectedComponentId(recordId);
        setListVersion((version) => version + 1);
    }, [projectId]);

    useEffect(() => {
        const board = boardRef.current;
        if (!board) return;

        const readType = (dataTransfer: DataTransfer | null) => {
            if (!dataTransfer) return null;
            const custom = dataTransfer.getData(DRAG_MIME);
            if (PALETTE.some((item) => item.type === custom)) return custom as ComponentType;
            const plain = dataTransfer.getData('text/plain');
            if (plain.startsWith('synkora-component:')) {
                const type = plain.slice('synkora-component:'.length);
                if (PALETTE.some((item) => item.type === type)) return type as ComponentType;
            }
            return null;
        };

        const onDragOver = (event: DragEvent) => {
            const type = event.dataTransfer?.types.includes(DRAG_MIME)
                || event.dataTransfer?.types.includes('text/plain');
            if (!type) return;
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        };

        const onDrop = (event: DragEvent) => {
            const type = readType(event.dataTransfer);
            if (!type) return;
            event.preventDefault();
            event.stopPropagation();
            void placeComponent(type, event.clientX, event.clientY);
        };

        board.addEventListener('dragover', onDragOver, true);
        board.addEventListener('drop', onDrop, true);
        return () => {
            board.removeEventListener('dragover', onDragOver, true);
            board.removeEventListener('drop', onDrop, true);
        };
    }, [placeComponent, store]);

    useEffect(() => {
        editorRef.current?.user.updateUserPreferences({ colorScheme: theme });
    }, [theme, store]);

    const handleMount = useCallback((editor: Editor) => {
        editorRef.current = editor;
        editor.user.updateUserPreferences({ colorScheme: themeRef.current });
        const stop = editor.store.listen(() => {
            const selected = editor.getSelectedShapes();
            const match = selected
                .map((shape) => componentRecordId(shape.meta))
                .find((id): id is string => Boolean(id));
            setSelectedComponentId(match ?? null);
        }, { source: 'user', scope: 'session' });

        return () => {
            stop();
            if (editorRef.current === editor) editorRef.current = null;
        };
    }, []);

    const focusComponent = useCallback((componentId: string) => {
        setSelectedComponentId(componentId);
        const editor = editorRef.current;
        if (!editor) return;
        const shape = editor.getCurrentPageShapes().find((item) => componentRecordId(item.meta) === componentId);
        if (!shape) return;
        editor.select(shape.id);
        editor.zoomToSelection({ animation: { duration: 220 } });
    }, []);

    if (!mounted || isLoading || !store) {
        return (
            <div className="flex h-full items-center justify-center bg-white dark:bg-zinc-950">
                <div className="text-center">
                    <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-lime-600"></div>
                    <p className="text-sm text-neutral-600 dark:text-neutral-300">Loading Architecture Map...</p>
                </div>
            </div>
        );
    }

    const saveLabel = saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Save failed' : 'Saved';

    return (
        <div className="flex h-full min-h-0 w-full overflow-hidden bg-white text-neutral-900 dark:bg-zinc-950 dark:text-zinc-100">
            <aside className="flex w-64 shrink-0 flex-col border-r border-neutral-200 bg-white dark:border-neutral-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between gap-2 border-b border-neutral-200 px-3 py-3 dark:border-neutral-800">
                    <div>
                        <p className="text-sm font-semibold">{projectName}</p>
                        <p className={`text-xs ${saveState === 'error' ? 'text-red-600' : 'text-neutral-500'}`}>{saveLabel}</p>
                    </div>
                    <ExportProjectButton projectId={projectId} projectName={projectName} />
                </div>

                <div className="border-b border-neutral-200 p-3 dark:border-neutral-800">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Add to board</h2>
                    <p className="mt-1 text-xs text-neutral-500">Drag a block onto the board. Its color matches the shape.</p>
                    <div className="mt-3 space-y-2">
                        {PALETTE.map((item) => {
                            const scheme = getComponentColorScheme(item.type);
                            return (
                                <button
                                    key={item.type}
                                    type="button"
                                    draggable
                                    onDragStart={(event) => {
                                        event.dataTransfer.setData(DRAG_MIME, item.type);
                                        event.dataTransfer.setData('text/plain', `synkora-component:${item.type}`);
                                        event.dataTransfer.effectAllowed = 'copy';
                                    }}
                                    onDoubleClick={(event) => {
                                        const board = boardRef.current?.getBoundingClientRect();
                                        if (!board) return;
                                        void placeComponent(item.type, board.left + board.width / 2, board.top + board.height / 2);
                                        event.preventDefault();
                                    }}
                                    className="flex w-full cursor-grab items-center gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium active:cursor-grabbing"
                                    style={{
                                        backgroundColor: theme === 'dark' ? `${scheme.primary}22` : scheme.light,
                                        borderColor: scheme.primary,
                                        color: theme === 'dark' ? scheme.primary : scheme.text,
                                    }}
                                >
                                    <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: scheme.primary }} />
                                    {getComponentTypeLabel(item.type)}
                                </button>
                            );
                        })}
                    </div>
                    {dropError && <p className="mt-2 text-xs text-red-600">{dropError}</p>}
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    <ComponentList
                        key={listVersion}
                        canvasId={canvasId}
                        projectId={projectId}
                        onViewDetails={focusComponent}
                    />
                </div>
            </aside>

            <div ref={boardRef} className="tl-board relative min-w-0 flex-1">
                <Tldraw
                    store={store}
                    onMount={handleMount}
                    licenseKey="tldraw-2026-02-25/WyJDd1FjTzVOWiIsWyIqIl0sMTYsIjIwMjYtMDItMjUiXQ.6SjAGtDmbrZj+mebgzhmbiRN715/aKs0UbEV6KdpgzimEELQQQaQhB4ashVhZ0DxtL2MVfijw6wi5U60u3zQ2A"
                />
            </div>

            {selectedComponentId && (
                <div className="h-full shrink-0">
                    <ComponentDetailPanel
                        variant="dock"
                        componentId={selectedComponentId}
                        onClose={() => {
                            setSelectedComponentId(null);
                            editorRef.current?.selectNone();
                        }}
                    />
                </div>
            )}
        </div>
    );
}
