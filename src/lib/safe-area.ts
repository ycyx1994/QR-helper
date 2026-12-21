import { isIos, isStandalone } from './pwa';

/** 探针测量当前 env(safe-area-inset-*) 值（px） */
function measure(name: 'safe-area-inset-top' | 'safe-area-inset-bottom'): number {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;top:0;left:0;width:0;height:env(${name});visibility:hidden;pointer-events:none`;
  document.body.appendChild(el);
  const v = el.offsetHeight; // height: env(...) → offsetHeight 即 inset 值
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
    const top = measure('safe-area-inset-top');
    const bottom = measure('safe-area-inset-bottom');
    if (top === lastTop && bottom === lastBottom) return;
    lastTop = top;
    lastBottom = bottom;
    const root = document.documentElement.style;
    root.setProperty('--sat', `${top}px`);
    root.setProperty('--sab', `${bottom}px`);
  };

  // 启动初期 webview 尚未铺满到状态栏下方，env() 会暂报 0；此刻冻结会把 0
  // 写死、盖掉 CSS 实时值（顶栏钻进状态栏一下再跳回）。等 load 后再冻结，
  // 之前保持 CSS 默认的实时 env()；个别机型 webview 铺满晚于 load，延时补测一次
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
