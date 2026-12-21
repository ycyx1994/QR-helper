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

  let lastTop = -1;
  let lastBottom = -1;
  const apply = () => {
    // 顶部：启动瞬间 env() 会误报 0（webview 尚未铺满）；standalone 下
    // 100vh-100dvh 恒等于状态栏高 ≈ 顶部安全区，取大者兜底（旧浏览器算式无效时探针得 0，自然回落到 env）
    const top = Math.max(
      measure('env(safe-area-inset-top)'),
      measure('calc(100vh - 100dvh)')
    );
    const bottom = measure('env(safe-area-inset-bottom)');
    if (top === lastTop && bottom === lastBottom) return;
    lastTop = top;
    lastBottom = bottom;
    const root = document.documentElement.style;
    root.setProperty('--sat', `${top}px`);
    // 底部仅在测得正值时覆盖：启动瞬间误报的 0 不写入（保留 CSS 实时 env() 自纠），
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
