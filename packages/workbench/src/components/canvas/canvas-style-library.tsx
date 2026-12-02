import { useEffect, useRef, useState } from "react";
import { Ban, Palette, Plus, Search, Sparkles, X } from "lucide-react";
import { Button } from "@infinite-canvas/plugin-sdk/ui/button";
import { useConfigStore, useEffectiveConfig } from "@workbench/stores/use-config-store";
import { builtinCanvasStyles, useCanvasStyleStore, type CanvasStyle } from "@workbench/stores/use-canvas-style-store";
import { buildGenerationConfig } from "@workbench/lib/canvas/canvas-generation-helpers";
import { requestImageQuestion } from "@workbench/services/api/image";
import { CanvasDialog } from "./canvas-dialog";

const filters = ["官方", "我的", "真人", "2D", "3D"] as const;
const field = "w-full rounded-lg border border-current/20 bg-current/5 px-3 py-2 outline-none focus:border-current/50";

export function CanvasStyleLibrary({ projectId }: { projectId: string }) {
    const [page, setPage] = useState<"library" | "editor" | null>(null);
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState<(typeof filters)[number]>("官方");
    const [editing, setEditing] = useState<CanvasStyle>();
    const selected = useCanvasStyleStore((state) => state.active[projectId]);
    const custom = useCanvasStyleStore((state) => state.custom);
    const active = [...builtinCanvasStyles, ...custom].find((style) => style.id === selected);
    const search = query.trim().toLowerCase();
    const styles = (filter === "我的" ? custom : builtinCanvasStyles)
        .filter((style) => filter === "官方" || style.category === filter)
        .filter((style) => `${style.name} ${style.description}`.toLowerCase().includes(search));
    const choose = (id: string) => {
        useCanvasStyleStore.getState().selectStyle(projectId, id);
        setPage(null);
    };
    const edit = (style?: CanvasStyle) => {
        setEditing(style);
        setPage("editor");
    };

    return <>
        <button type="button" onClick={() => setPage("library")} title={active?.name ?? "风格库"}
            className="flex max-w-40 shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium hover:bg-current/10" aria-label="风格库">
            <Palette className="size-4 shrink-0" /><span className="truncate">{active?.name ?? "风格库"}</span>
        </button>
        <CanvasDialog title={page === "editor" ? "自定义风格" : "风格库"} open={page !== null}
            onClose={() => setPage(page === "editor" ? "library" : null)} width={870}>
            {page === "editor" ? <StyleEditor initial={editing} onBack={() => setPage("library")} onSave={(style) => {
                useCanvasStyleStore.getState().saveStyle(projectId, style);
                setPage(null);
            }} /> : <div className="space-y-4 text-sm">
                <label className="flex items-center gap-2">
                    <Search className="size-4 shrink-0 opacity-65" />
                    <input className={field} aria-label="搜索风格" placeholder="搜索风格" value={query} onChange={(event) => setQuery(event.target.value)} />
                </label>
                <div className="flex flex-wrap items-center gap-1">
                    {filters.map((item) => <Button key={item} size="sm" variant={filter === item ? "secondary" : "ghost"} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</Button>)}
                    <Button className="ml-auto" size="sm" variant="outline" onClick={() => edit()}><Plus className="size-4" />自定义</Button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {filter === "官方" && (!search || "无风格".includes(search)) && <button type="button"
                        className="rounded-lg border border-current/15 p-2 text-left hover:border-current/50" aria-pressed={!active} onClick={() => choose("")}>
                        <span className="mb-2 grid aspect-video place-items-center rounded-md bg-current/5"><Ban className="size-6 opacity-60" /></span>无风格
                    </button>}
                    {styles.map((style) => <div key={style.id} className={`min-w-0 rounded-lg border p-2 ${selected === style.id ? "border-current" : "border-current/15 hover:border-current/50"}`}>
                        <button type="button" className="block w-full text-left" aria-pressed={selected === style.id} title={style.description} onClick={() => choose(style.id)}>
                            <span className="mb-2 grid aspect-video place-items-center overflow-hidden rounded-md bg-current/5" style={{ backgroundImage: style.swatch }}>
                                {style.images?.[0] ? <img src={style.images[0]} alt="" className="size-full object-cover" /> : !style.swatch && <Palette className="size-6 opacity-60" />}
                            </span>
                            <span className="block truncate">{style.name}</span>
                        </button>
                        {style.category === "我的" && <button type="button" className="mt-1 text-xs underline opacity-70" onClick={() => edit(style)}>编辑</button>}
                    </div>)}
                </div>
                {!styles.length && (filter !== "官方" || Boolean(search && !"无风格".includes(search))) && <p className="text-sm opacity-65">没有找到风格</p>}
            </div>}
        </CanvasDialog>
    </>;
}

function readImage(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

function StyleEditor({ initial, onBack, onSave }: { initial?: CanvasStyle; onBack: () => void; onSave: (style: CanvasStyle) => void }) {
    const [name, setName] = useState(initial?.name ?? "");
    const [description, setDescription] = useState(initial?.description ?? "");
    const [images, setImages] = useState(initial?.images ?? []);
    const [reading, setReading] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [error, setError] = useState("");
    const upload = useRef<HTMLInputElement>(null);
    const analysis = useRef<AbortController>(null);
    const config = useEffectiveConfig();
    useEffect(() => () => analysis.current?.abort(), []);

    const addImages = async (files: FileList | null) => {
        if (!files?.length || reading || analyzing || images.length >= 4) return;
        const selected = [...files].slice(0, 4 - images.length);
        if (selected.some((file) => !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024)) {
            setError("请选择单张不超过 5 MB 的图片。");
            return;
        }
        setReading(true);
        setError("");
        try {
            const data = await Promise.all(selected.map(readImage));
            setImages((current) => [...current, ...data].slice(0, 4));
        } catch {
            setError("读取图片失败，请重试。");
        } finally {
            setReading(false);
        }
    };
    const analyze = async () => {
        const requestConfig = buildGenerationConfig(config, undefined, "text");
        if (!useConfigStore.getState().isAiConfigReady(requestConfig, requestConfig.model)) {
            setError("请先在模型设置中配置支持图片输入的文本模型。");
            return;
        }
        const controller = new AbortController();
        analysis.current = controller;
        setAnalyzing(true);
        setError("");
        try {
            const description = await requestImageQuestion(requestConfig, [{
                role: "user",
                content: [
                    { type: "text", text: "提炼参考图共同的视觉风格，描述画风、色彩、光影、构图和材质。用简洁中文，只输出风格描述，不复述具体人物或场景。" },
                    ...images.map((url) => ({ type: "image_url" as const, image_url: { url } })),
                ],
            }], () => {}, { signal: controller.signal });
            if (!controller.signal.aborted) setDescription(description.trim().slice(0, 2000));
        } catch {
            if (!controller.signal.aborted) setError("反解失败，请检查文本模型是否支持图片输入后重试。");
        } finally {
            if (!controller.signal.aborted) setAnalyzing(false);
        }
    };

    return <form className="space-y-4 text-sm" onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && description.trim() && !reading && !analyzing) onSave({
            id: initial?.id ?? crypto.randomUUID(), name: name.trim(), description: description.trim(), category: "我的", images,
        });
    }}>
        <div className="grid gap-5 sm:grid-cols-[3fr_2fr]">
            <div className="space-y-4">
                <label className="block space-y-2">
                    <span className="flex justify-between"><span>风格名称 *</span><span className="opacity-55">{name.length}/20</span></span>
                    <input className={field} value={name} maxLength={20} required placeholder="给风格起个名字" onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="block space-y-2">
                    <span className="flex justify-between"><span>风格描述 *</span><span className="opacity-55">{description.length}/2000</span></span>
                    <textarea className={`${field} min-h-44 resize-y`} value={description} maxLength={2000} required placeholder="描述画风、色彩、光影和质感" onChange={(event) => setDescription(event.target.value)} />
                </label>
            </div>
            <div className="space-y-2">
                <p>参考图片</p>
                <div className="space-y-2 rounded-lg border border-dashed border-current/25 p-3"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => { event.preventDefault(); void addImages(event.dataTransfer.files); }}>
                    {images.length > 0 && <div className="grid grid-cols-2 gap-2">{images.map((image, index) => <div className="relative" key={index}>
                        <img src={image} alt={index === 0 ? "风格封面" : `参考图 ${index + 1}`} className="aspect-video w-full rounded object-cover" />
                        <button type="button" aria-label={`移除参考图 ${index + 1}`} disabled={analyzing} onClick={() => setImages((current) => current.filter((_, item) => index !== item))} className="absolute right-1 top-1 rounded bg-black/70 p-1 text-white"><X className="size-3" /></button>
                    </div>)}</div>}
                    <button type="button" disabled={images.length >= 4 || reading || analyzing} onClick={() => upload.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-md py-4 hover:bg-current/5 disabled:opacity-50">
                        <Plus className="size-4" />{reading ? "正在读取…" : "点击或拖入图片"}
                    </button>
                    <p className="text-center text-xs opacity-65">最多 4 张，第一张作为封面</p>
                    <input ref={upload} type="file" accept="image/*" multiple hidden onChange={(event) => { void addImages(event.target.files); event.target.value = ""; }} />
                </div>
                <Button type="button" size="sm" variant="outline" disabled={!images.length || analyzing || reading} onClick={() => void analyze()}><Sparkles className="size-4" />{analyzing ? "正在反解…" : "反解风格"}</Button>
            </div>
        </div>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onBack}>返回</Button>
            <Button type="submit" disabled={!name.trim() || !description.trim() || reading || analyzing}>保存并使用</Button>
        </div>
    </form>;
}
