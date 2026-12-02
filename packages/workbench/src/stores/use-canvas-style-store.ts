import localforage from "localforage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type CanvasStyle = {
    id: string;
    name: string;
    description: string;
    category: "真人" | "2D" | "3D" | "我的";
    images?: string[];
    swatch?: string;
};

export const builtinCanvasStyles: CanvasStyle[] = [
    { id: "soft-period", name: "古装柔光", category: "真人", description: "古装电影摄影，低对比柔光，柔和暖色，细腻织物质感，浅景深。", swatch: "linear-gradient(135deg,#705843,#e9cfb2,#b48476)" },
    { id: "cool-drama", name: "冷调都市剧", category: "真人", description: "写实都市剧摄影，青蓝冷调，克制的色彩，窗边侧光和自然肤色。", swatch: "linear-gradient(135deg,#142535,#387889,#abc9ce)" },
    { id: "warm-film", name: "日系胶片", category: "真人", description: "日系胶片摄影，柔和逆光，轻微颗粒，淡暖色调与自然阴影。", swatch: "linear-gradient(135deg,#72513e,#dca36a,#e9ddae)" },
    { id: "cel", name: "手绘赛璐璐", category: "2D", description: "手绘动画，清晰线条，平涂色块，边缘清晰的阴影，细致的背景美术。", swatch: "linear-gradient(135deg,#364a68,#7ea997,#f3c77c)" },
    { id: "ink", name: "水墨绘本", category: "2D", description: "水墨绘本，纸张纤维、墨色晕染、大面积留白，少量低饱和设色。", swatch: "linear-gradient(135deg,#263432,#79807a,#e9e2cd)" },
    { id: "clay", name: "黏土定格", category: "3D", description: "黏土定格动画，保留手塑痕迹，柔和棚拍光，圆润轮廓和哑光材质。", swatch: "linear-gradient(135deg,#9e5152,#cb8b71,#ebcb9f)" },
    { id: "render", name: "电影级 3D", category: "3D", description: "电影级三维渲染，真实材质、细腻反射、体积光与有层次的景深。", swatch: "linear-gradient(135deg,#18233f,#60558b,#d3bbcf)" },
];

type CanvasStyleState = {
    custom: CanvasStyle[];
    active: Record<string, string>;
    selectStyle: (projectId: string, styleId: string) => void;
    saveStyle: (projectId: string, style: CanvasStyle) => void;
};

export const useCanvasStyleStore = create<CanvasStyleState>()(persist((set) => ({
    custom: [],
    active: {},
    selectStyle: (projectId, styleId) => set((state) => ({ active: { ...state.active, [projectId]: styleId } })),
    saveStyle: (projectId, style) => set((state) => ({
        custom: [style, ...state.custom.filter((item) => item.id !== style.id)],
        active: { ...state.active, [projectId]: style.id },
    })),
}), {
    name: "infinite-canvas:styles",
    storage: createJSONStorage(() => localforage),
}));

export function canvasStylePrompt(projectId: string, prompt: string) {
    const { active, custom } = useCanvasStyleStore.getState();
    const id = active[projectId];
    const style = custom.find((item) => item.id === id) ?? builtinCanvasStyles.find((item) => item.id === id);
    return style ? `${prompt}\n\n【视觉风格】\n${style.description}` : prompt;
}
