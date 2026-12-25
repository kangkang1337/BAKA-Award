/**
 * 已实测可用的封面地址映射。
 *
 * Steam 的 `store_item_assets` 路径对较新的应用必须带 40 位内容哈希，无哈希地址会 404；
 * 而这些 AppID 的旧路径 `/steam/apps/{appid}/header.jpg` 也已经不存在，只能整体保留哈希路径。
 * 本地静态导出用的是 server/steam-cover-overrides.ts，这里是 Worker 侧的同款副本，两份需要同步；
 * 新增条目时也要更新 server/steam-cover.test.ts 里的数量断言。
 */
export const STEAM_COVER_OVERRIDES: Readonly<Record<number, string>> = {
  // STORY OF SEASONS: Grand Bazaar
  2508780: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2508780/677824c9ff62d7a20678ff5583592c1d89de1b57/header.jpg',
  // Counter-Strike:Global Offensive
  4465480: 'https://shared.steamstatic.com/store_item_assets/steam/apps/4465480/a7ec167096e887d775d775fbb8b7b5efc4186291/header.jpg',
  // DragonSword : Awakening
  4570720: 'https://shared.steamstatic.com/store_item_assets/steam/apps/4570720/96a897e98f4472e656fbe6681191b3066cab6056/header.jpg',
  // Touhou Koumakyou: New Classic - the Embodiment of Scarlet Devil
  4659620: 'https://shared.steamstatic.com/store_item_assets/steam/apps/4659620/e1fc78d7ff003b772b8637de6440c541c25fa0b9/header.jpg',
  // How to Fish
  4001890: 'https://shared.steamstatic.com/store_item_assets/steam/apps/4001890/45c4ddff4901e32c4b8b643e1b97d0d01898d299/header.jpg',
  // Far Far West（官方 header 是 alt assets 变体）
  3124540: 'https://shared.steamstatic.com/store_item_assets/steam/apps/3124540/5473eb1bbfdcbd1d1585d47bdc07752caf3105c9/header_alt_assets_4.jpg',
  // F1® 25
  3059520: 'https://shared.steamstatic.com/store_item_assets/steam/apps/3059520/76dc8ac45f1bd6dec26e04434ca1c8814e7bb330/header.jpg',
  // Formula Legends
  3194360: 'https://shared.steamstatic.com/store_item_assets/steam/apps/3194360/28d6f3aa14926a8d40df0fe4c432cbe8343f77e2/header.jpg',
  // PEAK
  3527290: 'https://shared.steamstatic.com/store_item_assets/steam/apps/3527290/31bac6b2eccf09b368f5e95ce510bae2baf3cfcd/header.jpg',
  // 这是谐音梗
  4164310: 'https://shared.steamstatic.com/store_item_assets/steam/apps/4164310/94fea888633f0239c5fa8c1644c54253c03cb1d7/header.jpg',
}
