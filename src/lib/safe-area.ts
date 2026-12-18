import { isIos } from './pwa';

/** 探针测量当前 env(safe-area-inset-*) 值（px） */
function measure(name: 'safe-area-inset-top' | 'safe-area-inset-bottom'): number {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:0 env(${name})`;
  document.body.appendChild(el);
  const v = el.offsetHeight; // height:0 + 上下 padding → offsetHeight 即 inset 值
  el.remove();
  return v;
}

/**
 * iOS PWA：viewport-fit=cover + black-translucent 下，WebKit 在滚动/动态视口
 * 变化过程中会重新采样 env(safe-area-inset-*)，偶发瞬时抖动，导致
 * position:fixed 底栏随之上下跳动。加载后把安全区内边距冻结成 CSS 变量
 * （--sat / --sab），仅在横竖屏切换或尺寸稳定后再更新。
 * 其他平台 env() 取值稳定，保持 app.css 里的 CSS 默认值即可。
 */
export function initSafeArea(): void {
  if (!isIos()) return;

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

  apply();

  // resize（键盘弹出/收起、视口高度变化）伴随 env() 抖动采样，等稳定后再更新
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = () => {
    clearTimeout(timer);
    timer = setTimeout(apply, 300);
  };
  window.addEventListener('resize', debounced);
  window.addEventListener('orientationchange', debounced);
}
