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
    reset: 'Varsayılana dön',
    copy: 'Değerleri kopyala',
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
    cornerRadius: 'Köşe yuvarlaklığı'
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
    reset: 'Reset',
    copy: 'Copy Values',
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
    cornerRadius: 'Corner radius'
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
