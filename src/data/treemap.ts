/**
 * 时长全景用的矩形树图布局。
 *
 * 二分切割：按累计值把列表分成两半，沿当前矩形的长边切，递归到单个元素。
 * 比 squarified 简单很多，视觉上足够——大面积块不会被切得太碎。
 */

export interface TreemapItem<T> {
  value: number
  data: T
}

export interface TreemapNode<T> {
  x: number
  y: number
  w: number
  h: number
  value: number
  data: T
}

const sum = (items: TreemapItem<unknown>[]) => items.reduce((total, item) => total + item.value, 0)

/** 把元素铺满 (x, y, w, h)；调用方负责先按 value 降序排好。 */
function layout<T>(items: TreemapItem<T>[], x: number, y: number, w: number, h: number): TreemapNode<T>[] {
  if (!items.length) return []
  if (items.length === 1) {
    const only = items[0]!
    return [{ x, y, w, h, value: only.value, data: only.data }]
  }

  const total = sum(items)
  // 找到累计值最接近一半的位置，两边都不为空
  let accumulated = 0
  let split = 1
  for (; split < items.length; split += 1) {
    const next = accumulated + (items[split - 1]?.value ?? 0)
    if (next >= total / 2) { accumulated = next; break }
    accumulated = next
  }
  split = Math.min(Math.max(split, 1), items.length - 1)

  const head = items.slice(0, split)
  const tail = items.slice(split)
  const headValue = sum(head)
  const ratio = total > 0 ? headValue / total : 0

  if (w >= h) {
    const headWidth = w * ratio
    return [
      ...layout(head, x, y, headWidth, h),
      ...layout(tail, x + headWidth, y, w - headWidth, h),
    ]
  }
  const headHeight = h * ratio
  return [
    ...layout(head, x, y, w, headHeight),
    ...layout(tail, x, y + headHeight, w, h - headHeight),
  ]
}

/** 入口：传入原始区间，返回所有矩形。零值会被丢掉。 */
export function treemap<T>(items: TreemapItem<T>[], width: number, height: number): TreemapNode<T>[] {
  const usable = items.filter(item => item.value > 0).sort((left, right) => right.value - left.value)
  if (!usable.length || width <= 0 || height <= 0) return []
  return layout(usable, 0, 0, width, height)
}
