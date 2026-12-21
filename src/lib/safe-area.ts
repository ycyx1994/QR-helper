import { isIos, isStandalone } from './pwa';

/** 探针测量任意 CSS 高度表达式（px），如 env(safe-area-inset-top) 或 calc(100vh - 100dvh) */
function measure(expr: string): number {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;top:0;left:0;width:0;height:${expr};visibility:hidden;pointer-events:none`;
  document.body.appendChild(el);
  const v = el.offsetHeight; // height: <expr> → offsetHeight 即表达式值
  el.remove();
  return v;
}

/**
 * 机型安全区预估（仅启动瞬间 env() 误报 0 时兜底，按屏幕尺寸归类）：
 * 刘海/灵动岛 iPhone 顶部 44~63pt、底部 34pt；Home 键 iPhone 20/0；iPad 24/20。
 * env() 一旦给出正值即以实测为准，预估只补启动窗口。
 */
function guessInsets(): { top: number; bottom: number } {
  const a = Math.min(screen.width, screen.height);
  const b = Math.max(screen.width, screen.height);
  if (!a || !b) return { top: 0, bottom: 0 };
  if (a >= 768) return { top: 24, bottom: 20 }; // iPad
  if (b >= 812) return { top: 63, bottom: 34 }; // 刘海/灵动岛 iPhone（取实际上界）
  return { top: 20, bottom: 0 }; // Home 键 iPhone
}

/**
 * iOS 主屏幕 PWA：viewport-fit=cover + black-translucent 下，WebKit 在滚动/动态视口
 * 变化过程中会重新采样 env(safe-area-inset-*)，偶发瞬时抖动（顶栏被刘海遮住、
 * 底栏上下跳动）。加载后把安全区内边距冻结成 CSS 变量（--sat / --sab），
 * 仅在横竖屏切换或尺寸稳定后再更新。
 * Safari 浏览器模式下 env() 随地址栏折叠正常变化，保持 CSS 默认实时取值。
 */
export function initSafeArea(): void {
  if (!isIos() || !isStandalone()) return;
  // 供 app.css 识别 iOS 主屏幕 PWA（高度单位等平台特例），不依赖 display-mode 媒体查询
  document.documentElement.classList.add('ios-standalone');

  const guess = guessInsets();
  // 仅竖屏套用预估（横屏安全区完全不同）；启动瞬间视口尺寸也可能未就绪，后续 apply 会重判
  const portrait = () => window.innerHeight >= window.innerWidth;

  let lastTop = -1;
  let lastBottom = -1;
  const apply = () => {
    const envTop = measure('env(safe-area-inset-top)');
    const envBottom = measure('env(safe-area-inset-bottom)');
    // 100vh-100dvh = 状态栏高 ≈ 顶部安全区（env 正常后可交叉校验取大）
    const delta = measure('calc(100vh - 100dvh)');
    // 启动瞬间 env() 误报 0 且视口差值尚未生效：两个运行时信号都不可信，
    // 用机型预估兜底保证首帧不塌；env() 给出正值后即以实测为准
    const p = portrait();
    const top =
      envTop > 0 ? Math.max(envTop, delta) : Math.max(p ? guess.top : 0, delta);
    const bottom = envBottom > 0 ? envBottom : p ? guess.bottom : 0;
    if (top === lastTop && bottom === lastBottom) return;
    lastTop = top;
    lastBottom = bottom;
    const root = document.documentElement.style;
    root.setProperty('--sat', `${top}px`);
    // 底部仅在测得/预估正值时覆盖：误报的 0 不写入（保留 CSS 实时 env() 自纠），
    // env 抖动到 0 时也不会把已冻结的正确值拉回去
    if (bottom > 0) root.setProperty('--sab', `${bottom}px`);
  };

  // main.ts 在 mount 前调用：首帧前即给出正确顶部，不给标题钻进状态栏的机会；
  // load/延时补测覆盖 webview 铺满晚于脚本、env 后到等场景（幂等）
  apply();
  const boot = () => {
    apply();
    setTimeout(apply, 800);
  };
  if (document.readyState === 'complete') boot();
  else window.addEventListener('load', boot, { once: true });
  // 后台返回等场景安全区可能变化，及时重测（幂等）
  window.addEventListener('pageshow', apply);

  // resize（键盘弹出/收起、视口高度变化）伴随 env() 抖动采样，等稳定后再更新
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = () => {
    clearTimeout(timer);
    timer = setTimeout(apply, 300);
  };
  window.addEventListener('resize', debounced);
  window.addEventListener('orientationchange', debounced);
}
