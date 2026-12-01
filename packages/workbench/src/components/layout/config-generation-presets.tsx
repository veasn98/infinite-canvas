import { ImageSettingsPanel } from "@workbench/components/image-settings-panel";
import { VideoSettingsPanel } from "@workbench/components/video-settings-panel";
import { canvasThemes } from "@workbench/lib/canvas-theme";
import { useThemeStore } from "@workbench/stores/use-theme-store";
import { useConfigStore } from "@workbench/stores/use-config-store";

export function ConfigGenerationPresets() {
    const { config, updateConfig } = useConfigStore();
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    return <div className="space-y-6">
        <div><h3 className="text-sm font-semibold">图片与视频预设</h3><p className="mt-2 text-sm text-muted-foreground">调整参数后点击书签按钮保存。选择预设即可套用，也可更新、重命名或删除；创作页与画布参数面板共享这些预设。</p></div>
        <div className="grid items-start gap-8 xl:grid-cols-2">
            <ImageSettingsPanel config={config} onConfigChange={updateConfig} theme={theme} className="min-w-0 space-y-4" />
            <VideoSettingsPanel config={config} onConfigChange={updateConfig} theme={theme} className="min-w-0 space-y-4" />
        </div>
    </div>;
}
