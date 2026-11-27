export type Locale = 'tr' | 'en'

const patternTitles = {
  tr: {
    yahyali: 'Yahyalı halısı',
    'islam-yesili': 'İslam yeşili',
    kayseri: 'Kayseri halısı',
    'osmanli-kirmizisi': 'Osmanlı kırmızısı',
    'selcuklu-mavi-1': 'Selçuklu mavisi 1',
    'selcuklu-mavi-2': 'Selçuklu mavisi 2',
    'osmanli-tipi-1': 'Osmanlı tipi 1',
    'osmanli-tipi-2': 'Osmanlı tipi 2',
    'selcuklu-mavi-3': 'Selçuklu mavisi 3',
    anadolu: 'Anadolu'
  },
  en: {
    yahyali: 'Yahyalı halısı',
    'islam-yesili': 'İslam yeşili',
    kayseri: 'Kayseri halısı',
    'osmanli-kirmizisi': 'Osmanlı kırmızısı',
    'selcuklu-mavi-1': 'Selçuklu mavisi 1',
    'selcuklu-mavi-2': 'Selçuklu mavisi 2',
    'osmanli-tipi-1': 'Osmanlı tipi 1',
    'osmanli-tipi-2': 'Osmanlı tipi 2',
    'selcuklu-mavi-3': 'Selçuklu mavisi 3',
    anadolu: 'Anadolu'
  }
} as const

const text = {
  tr: {
    show: 'Halıyı ser',
    hide: 'Halıyı kaldır',
    center: 'Ortaya taşı',
    pattern: 'Desen',
    settings: 'Ayarlar…',
    startup: 'Windows ile başlat',
    quit: 'Çıkış',
    settingsTitle: 'Hereke ayarları',
    featuresTitle: 'Halının üstünde',
    motionTitle: 'Hareket',
    clothTitle: 'Kumaş',
    lookTitle: 'Görünüş',
    bumpsHint: 'Masaüstü ikonları halıyı kabartır.',
    catsHint: 'Halının üzerinde dolaşırlar. Yok dersen hiçbiri kalmaz.',
    fewerCats: 'Bir kedi eksilt',
    moreCats: 'Bir kedi ekle',
    none: 'Yok',
    robotHint: 'Halının üzerinde gezer.',
    reset: 'Varsayılana dön',
    copy: 'Değerleri kopyala',
    copied: 'Kopyalandı',
    add: 'Resim ekle',
    trash: 'Halıyı kaldır',
    deletePattern: 'Bu deseni sil',
    chooseImage: 'Halı deseni olarak bir resim seç',
    gravity: 'Yerçekimi',
    timeScale: 'Hız',
    floorFriction: 'Zemin sürtünmesi',
    moveRigidity: 'Ortadan sürükleyince birlikte gitsin',
    dragFriction: 'Ortadan sürüklerken sürtünme',
    bend: 'Sertlik',
    grabLift: 'Kaldırma yüksekliği',
    grabFollow: 'Eli takip',
    collisionScale: 'Kat kalınlığı',
    columns: 'Kumaş detayı',
    sideThickness: 'Kenar kalınlığı',
    shadowAlpha: 'Gölge',
    cornerRadius: 'Köşe yuvarlaklığı',
    bumps: 'İkon tümsekleri',
    cats: 'Kediler',
    robot: 'Robot süpürge'
  },
  en: {
    show: 'Lay Out the Rug',
    hide: 'Put the Rug Away',
    center: 'Move Rug to Center',
    pattern: 'Pattern',
    settings: 'Tune the Feel…',
    startup: 'Start with Windows',
    quit: 'Quit Hereke',
    settingsTitle: 'Hereke settings',
    featuresTitle: 'On the rug',
    motionTitle: 'Motion',
    clothTitle: 'Cloth',
    lookTitle: 'Look',
    bumpsHint: 'Desktop icons raise the cloth.',
    catsHint: 'They walk around on the rug. None removes them.',
    fewerCats: 'Fewer cats',
    moreCats: 'More cats',
    none: 'None',
    robotHint: 'It drives around on the rug.',
    reset: 'Reset',
    copy: 'Copy Values',
    copied: 'Copied',
    add: 'Add your own image',
    trash: 'Put the rug away',
    deletePattern: 'Delete this pattern',
    chooseImage: 'Choose an image to use as the rug pattern',
    gravity: 'Gravity',
    timeScale: 'Speed',
    floorFriction: 'Floor friction',
    moveRigidity: 'Move as one piece',
    dragFriction: 'Friction while moving',
    bend: 'Stiffness',
    grabLift: 'Lift height',
    grabFollow: 'Follow speed',
    collisionScale: 'Fold thickness',
    columns: 'Cloth detail',
    sideThickness: 'Edge thickness',
    shadowAlpha: 'Shadow',
    cornerRadius: 'Corner radius',
    bumps: 'Icon bumps',
    cats: 'Cats',
    robot: 'Robot vacuum'
  }
} as const

export type TextKey = keyof (typeof text)['en']

export function localeOf(tag: string): Locale {
  return tag.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}

export function t(locale: Locale, key: TextKey): string {
  return text[locale][key]
}

export function patternTitle(locale: Locale, id: string): string {
  const stem = id.startsWith('local:') ? id.slice('local:'.length) : id
  const titles: Record<string, string> = patternTitles[locale]
  return titles[stem] ?? stem
}
