import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildStoreBrowseJsonUrl, buildStoreBrowseUrl, parseStoreBrowseResponse } from '../worker/steam-library/src/steam.ts'

const checkedAt = '2026-12-02T00:00:00.000Z'
const hashed = (appId: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/header.jpg`

test('buildStoreBrowseUrl uses indexed ids instead of input_json', () => {
  const url = buildStoreBrowseUrl('test-key', [730, 400])
  assert.equal(url.searchParams.get('ids[0][appid]'), '730')
  assert.equal(url.searchParams.get('ids[1][appid]'), '400')
  assert.equal(url.searchParams.get('context[country_code]'), 'CN')
  assert.equal(url.searchParams.get('data_request[include_all_purchase_options]'), 'true')
  assert.equal(url.searchParams.get('data_request[include_best_purchase_option]'), 'true')
  // 曾经用错过的参数，不能再出现
  assert.equal(url.searchParams.get('input_json'), null)
})

function payloadWith(items: unknown[], key: 'store_items' | 'items' = 'store_items') {
  return { response: { [key]: items } }
}

test('buildStoreBrowseJsonUrl keeps the input_json fallback intact', () => {
  const url = buildStoreBrowseJsonUrl('test-key', [730, 400])
  const raw = url.searchParams.get('input_json')
  assert.ok(raw)
  const parsed = JSON.parse(raw) as { ids: Array<{ appid: number }>; data_request: Record<string, boolean> }
  assert.deepEqual(parsed.ids, [{ appid: 730 }, { appid: 400 }])
  assert.equal(parsed.data_request.include_all_purchase_options, true)
  assert.equal(parsed.data_request.include_best_purchase_option, true)
})

test('parseStoreBrowseResponse maps a CNY price and keeps the hashed cover', () => {
  const result = parseStoreBrowseResponse(payloadWith([{
    appid: 730,
    success: 1,
    assets: { header: hashed(730) },
    best_purchase_option: { price: { currency_code: 'CNY', original_price: 4500, final_price: 2250 } },
  }]), null, checkedAt)
  assert.ok(result)
  const item = result.get(730)
  assert.equal(item?.status, 'ready')
  assert.equal(item?.region, 'cn')
  assert.equal(item?.currency, 'CNY')
  assert.equal(item?.initial, 4500)
  assert.equal(item?.final, 2250)
  assert.equal(item?.headerImage, hashed(730))
})

test('parseStoreBrowseResponse converts a USD price with the stored exchange rate', () => {
  const result = parseStoreBrowseResponse(payloadWith([{
    appid: 40,
    assets: { header: hashed(40) },
    purchase_options: [{ price: { currency_code: 'USD', original_price: 1000, final_price: 800 } }],
  }]), { rate: 7.2, fetchedAt: '2026-12-01T00:00:00.000Z' }, checkedAt)
  const item = result?.get(40)
  assert.equal(item?.status, 'ready')
  assert.equal(item?.region, 'us')
  assert.equal(item?.initial, 7200)
  assert.equal(item?.final, 5760)
  assert.equal(item?.exchangeRate, 7.2)
})

test('parseStoreBrowseResponse treats a zero final price as free', () => {
  const result = parseStoreBrowseResponse(payloadWith([{
    appid: 570,
    assets: { header: hashed(570) },
    best_purchase_option: { price: { currency_code: 'CNY', original_price: 0, final_price: 0 } },
  }]), null, checkedAt)
  assert.equal(result?.get(570)?.status, 'free')
  assert.equal(result?.get(570)?.final, 0)
})

test('parseStoreBrowseResponse keeps a cover for items without a price', () => {
  const result = parseStoreBrowseResponse(payloadWith([
    { appid: 1, assets: { header: hashed(1) }, is_free: true },
    { appid: 2, assets: { header: hashed(2) } },
    { appid: 3, success: 0, assets: { header: hashed(3) } },
  ]), null, checkedAt)
  assert.equal(result?.get(1)?.status, 'free')
  assert.equal(result?.get(2)?.status, 'unknown')
  assert.equal(result?.get(2)?.headerImage, hashed(2))
  assert.equal(result?.get(3)?.status, 'unknown')
  assert.equal(result?.get(3)?.headerImage, hashed(3))
})

test('parseStoreBrowseResponse rejects foreign currency without a rate', () => {
  const result = parseStoreBrowseResponse(payloadWith([{
    appid: 9,
    best_purchase_option: { price: { currency_code: 'JPY', original_price: 1000, final_price: 1000 } },
  }]), null, checkedAt)
  assert.equal(result?.get(9)?.status, 'unknown')
  assert.equal(result?.get(9)?.initial, null)
})

test('parseStoreBrowseResponse accepts the items alias and id field', () => {
  const result = parseStoreBrowseResponse(payloadWith([{
    id: 12,
    best_purchase_option: { price: { currency_code: 'CNY', original_price: 100, final_price: 100 } },
  }], 'items'), null, checkedAt)
  assert.equal(result?.get(12)?.status, 'ready')
  assert.equal(result?.get(12)?.final, 100)
})

test('parseStoreBrowseResponse returns null when the payload shape is unknown', () => {
  assert.equal(parseStoreBrowseResponse(null, null, checkedAt), null)
  assert.equal(parseStoreBrowseResponse({ response: {} }, null, checkedAt), null)
  assert.equal(parseStoreBrowseResponse({ response: { store_items: 'nope' } }, null, checkedAt), null)
})

test('parseStoreBrowseResponse ignores unusable covers', () => {
  const result = parseStoreBrowseResponse(payloadWith([{
    appid: 77,
    assets: { header: 'https://evil.example.com/store_item_assets/steam/apps/77/aaaa/header.jpg' },
    best_purchase_option: { price: { currency_code: 'CNY', original_price: 100, final_price: 100 } },
  }]), null, checkedAt)
  // 价格照常解析，但非白名单主机的封面被丢弃
  assert.equal(result?.get(77)?.status, 'ready')
  assert.equal(result?.get(77)?.headerImage, null)
})
