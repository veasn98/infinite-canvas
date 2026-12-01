import { useState } from "react";
import { BookmarkPlus, Check, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@infinite-canvas/plugin-sdk/ui/button";
import { Input } from "@infinite-canvas/plugin-sdk/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@infinite-canvas/plugin-sdk/ui/select";
import { toast } from "sonner";
import type { AiConfig } from "@workbench/stores/use-config-store";
import { imagePresetKeys, videoPresetKeys, presetValues, useGenerationPresetStore, type PresetKind, type PresetKey } from "@workbench/stores/use-generation-preset-store";

export function GenerationPresetControls({ kind, config, onApply, fixedRatio = false }: {
    kind: PresetKind;
    config: AiConfig;
    onApply: (values: Partial<Record<PresetKey, string>>) => void;
    fixedRatio?: boolean;
}) {
    const { presets, save, remove } = useGenerationPresetStore();
    const [selectedId, setSelectedId] = useState("");
    const [editing, setEditing] = useState<"new" | "rename" | null>(null);
    const [name, setName] = useState("");
    const list = presets.filter((item) => item.kind === kind);
    const selected = list.find((item) => item.id === selectedId);
    const keys = kind === "image" ? imagePresetKeys : videoPresetKeys;
    const apply = (id: string) => {
        const preset = list.find((item) => item.id === id);
        if (!preset) return;
        setSelectedId(id);
        onApply(Object.fromEntries(keys.filter((key) => !(fixedRatio && (key === "size" || key === "count"))).filter((key) => typeof preset.values[key] === "string").map((key) => [key, preset.values[key]])));
    };
    const submit = () => {
        if (!name.trim()) return;
        if (editing === "rename" && selected) save({ ...selected, name: name.trim() });
        else {
            const id = crypto.randomUUID();
            save({ id, name: name.trim(), kind, values: presetValues(kind, config) });
            setSelectedId(id);
        }
        setEditing(null);
        toast.success("预设已保存");
    };
    return <div className="space-y-2" onMouseDown={(event) => event.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-1">
            <Select value={selected?.id ?? ""} onValueChange={apply}>
                <SelectTrigger className="min-w-0 flex-1" aria-label={kind === "image" ? "图片预设" : "视频预设"}><SelectValue placeholder="选择预设" /></SelectTrigger>
                <SelectContent>{list.length ? list.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>) : <div className="px-2 py-3 text-xs text-muted-foreground">暂无预设，保存当前参数即可创建</div>}</SelectContent>
            </Select>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="保存为新预设" title="保存当前参数为新预设" onClick={() => { setName(""); setEditing("new"); }}><BookmarkPlus className="size-4" /></Button>
            {selected ? <>
                <Button type="button" variant="ghost" size="xs" onClick={() => apply(selected.id)}>套用</Button>
                <Button type="button" variant="ghost" size="xs" onClick={() => { save({ ...selected, values: presetValues(kind, config) }); toast.success("预设参数已更新"); }}>更新</Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="重命名预设" onClick={() => { setName(selected.name); setEditing("rename"); }}><Pencil className="size-3.5" /></Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="删除预设" onClick={() => { const previous = selected; remove(selected.id); setSelectedId(""); setEditing(null); toast("预设已删除", { action: { label: "撤销", onClick: () => save(previous) } }); }}><Trash2 className="size-3.5" /></Button>
            </> : null}
        </div>
        {editing ? <div className="flex items-center gap-1">
            <Input autoFocus aria-label="预设名称" placeholder="输入预设名称" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } if (event.key === "Escape") { event.stopPropagation(); setEditing(null); } }} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label="确认保存预设" disabled={!name.trim()} onClick={submit}><Check className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="取消编辑预设" onClick={() => setEditing(null)}><X className="size-4" /></Button>
        </div> : null}
    </div>;
}
