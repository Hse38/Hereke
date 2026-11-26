<p align="center">
  <img src="docs/icon.png" width="120" alt="Selçuklu çift başlı kartal">
</p>

<h1 align="center">Hereke</h1>

<p align="center">
  <strong>Masaüstüne serilen bir kumaş halı.</strong><br>
  Pencerelerin altında durur, ikonların üstünde kalır.<br>
  Ortadan tutup sürüklersin, köşesinden tutup katlarsın.
</p>

<p align="center">
  <em>A cloth rug for the Windows desktop. It sits under your windows and over the icons.</em>
</p>

<p align="center">
  <img src="docs/rugs/yahyali.jpg" width="760" alt="Yahyalı halısı">
</p>

Adı Osmanlı saray halısı Hereke'den gelir. Simgesi Selçuklu çift başlı kartaldır. macOS uygulaması [Desktop Rug](https://github.com/t42ji2ji/desktop-rug) üzerinden Windows 10 ve 11 için yapılmış bir porttur. Kumaşın fizik ve animasyon sabitleri orijinaldeki gibidir.

## Desenler

Hepsi uygulamanın içindedir. Sağ tıkla açılan şeritten, ya da tepsideki kartaldan seçilir.

| | |
|---|---|
| <img src="docs/rugs/yahyali.jpg" width="420" alt="Yahyalı halısı"><br>**Yahyalı halısı** | <img src="docs/rugs/islam-yesili.jpg" width="420" alt="İslam yeşili"><br>**İslam yeşili** |
| <img src="docs/rugs/kayseri.jpg" width="420" alt="Kayseri halısı"><br>**Kayseri halısı** | <img src="docs/rugs/osmanli-kirmizisi.jpg" width="420" alt="Osmanlı kırmızısı"><br>**Osmanlı kırmızısı** |
| <img src="docs/rugs/selcuklu-mavi-1.jpg" width="420" alt="Selçuklu mavisi 1"><br>**Selçuklu mavisi 1** | <img src="docs/rugs/selcuklu-mavi-2.jpg" width="420" alt="Selçuklu mavisi 2"><br>**Selçuklu mavisi 2** |
| <img src="docs/rugs/osmanli-tipi-1.jpg" width="420" alt="Osmanlı tipi 1"><br>**Osmanlı tipi 1** | <img src="docs/rugs/osmanli-tipi-2.jpg" width="420" alt="Osmanlı tipi 2"><br>**Osmanlı tipi 2** |
| <img src="docs/rugs/selcuklu-mavi-3.jpg" width="420" alt="Selçuklu mavisi 3"><br>**Selçuklu mavisi 3** | <img src="docs/rugs/anadolu.jpg" width="420" alt="Anadolu"><br>**Anadolu** |

Şeritteki **+** ile kendi resmini de desen yapabilirsin.

## Kullanım

| Bunu yap | Sonuç |
|---|---|
| Halının ortasından sürükle | Halının tamamı kayar |
| Kenar veya köşeden sürükle | O kısım kalkar ve katlanır |
| Halıya sağ tık | Düzen çubuğu: boyut, taşıma, desen, kaldırma |
| Çöp kutusu | Halıyı katlayıp kaldırır |

Tepsideki kartal ikonundan halıyı yeniden serersin, ortaya taşırsın, deseni seçersin, hissi ayarlarsın, Windows ile başlamasını açarsın ve çıkarsın.

Halı düz durur. İkonların üstüne tümsek basmaz.

## Çalıştırma

```sh
pnpm install
pnpm dev
```

Kurucu ve taşınabilir dosya `pnpm dist` ile çıkar. Kurulum kullanıcı hesabınadır, yönetici istemez. Uygulama imzasızdır; Windows SmartScreen bilinmeyen yayıncı uyarısı gösterebilir.

```sh
pnpm test
pnpm dist
```

`reference/` yerel bir salt okunur klondur ve bu depoya girmez.

## Kaynak

[Terkel'in desktop rug'ı](https://x.com/terkelg/status/2107540718461886464) ([desktop.cleaning](https://desktop.cleaning)) ilham kaynağıdır. Bu depo, [Desktop Rug](https://github.com/t42ji2ji/desktop-rug) uygulamasının Windows portudur. Desenler bu proje için, Anadolu halı geleneğinden esinlenerek çizildi.

## Lisans

[GPL-3.0](LICENSE). Kaynak kodu GPL-3.0 ile lisanslıdır. Orijinal: <https://github.com/t42ji2ji/desktop-rug>.
