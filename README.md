# Feline Procedural 3D (V0.1) — 纯代码超精细 3D 猫咪资产原型

零外部 `.glb` 模型、零外部贴图，100% 由纯数学函数与 WebGL 着色器在浏览器实时生成的 3D 猫咪胸像资产。

## 目录结构
- `index.html`：模块化入口页面（通过本地 HTTP 服务器如 `python3 -m http.server 8080` 或 `npx serve .` 打开）
- `src/core/sdf-math.js`：SDF 有向距离场原语、Smooth-Min 融合与挖槽算子
- `src/core/surface-nets.js`：纯 JS Surface Nets 等值面网格化 + Taubin 保体积平滑 + 解析法线
- `src/anatomy/feline-bust-sdf.js`：猫科头骨、颧骨、眼眶、鼻梁、胡须垫、凹面耳廓与胸像解剖配方
- `src/organs/feline-organs.js`：双层折射猫眼（纤维虹膜+竖瞳+湿润角膜）、鹅卵石湿润鼻头、多排胡须与耳毛
- `src/groom/strand-groomer.js`：52,000+ GPU 实例化簇化 3D 发丝、分区梳理流场、Agouti 三段色环与逆光着色器
- `src/studio/photo-stage.js`：程序化窗光 HDRI 摄影棚
- `src/main.js`：主装配与 360° 检视交互控制器
