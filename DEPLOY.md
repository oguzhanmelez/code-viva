# Yayına alma

Site üç ücretsiz hizmette çalışır. Hesapları ve anahtarları sen açarsın; anahtarlar yalnız Render'ın ortam değişkenlerine yazılır, depoya girmez.

| Hizmet | Görevi | Ücretsiz planın sınırı |
|---|---|---|
| **Render** | Siteyi ve soru hazırlayan agent'ı çalıştırır | 15 dakika kimse girmezse uyur, ilk açılış bir dakikayı bulur |
| **Neon** | Hesaplar, sözlüler, harcama kaydı | Bu iş için yeterli |
| **Vercel Sandbox** | Ziyaretçinin kodunu ağı kapalı sanal makinede çalıştırır | Ayda 5 saat işlemci, aynı anda 10 makine |

## Sıra

1. **Depo:** Kod GitHub'da olmalı.
2. **Neon:** Frankfurt bölgesinde proje aç, bağlantı adresini kopyala → `DATABASE_URL`. Tabloları site ilk açılışta kendisi kurar.
3. **Vercel:** Boş bir proje aç. Hesap ayarlarından **yalnız bu projeye yetkili** erişim anahtarı üret → `VERCEL_TOKEN`. Takım kimliği → `VERCEL_TEAM_ID`, proje kimliği → `VERCEL_PROJECT_ID`.
4. **OpenRouter:** Site için ayrı bir anahtar aç, anahtarın kendi harcama sınırını 5 $ yap → `OPENROUTER_API_KEY`.
5. **GitHub girişi:** Settings → Developer settings → OAuth Apps → New. Anahtarlar → `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`. Dönüş adresi:

   ```text
   https://kod-sozlusu.onrender.com/giris/github/donus
   ```

6. **Render:** New → Blueprint, depoyu seç. `render.yaml` okunur, yukarıdaki değerler sorulur.
7. **Otomatik yayın:** [Render'ın GitHub uygulamasını](https://github.com/apps/render) kur, "Only select repositories" ile yalnız bu depoyu seç. Kurulmazsa Render yeni kodu fark etmez, her sürümü elle çıkarman gerekir.
8. Render farklı bir adres verdiyse GitHub'daki dönüş adresini düzelt.

3. adım atlanırsa site yine çalışır, ama sorular yalnız kod okunarak hazırlanır: "Ne olur?" ve test soruları sorulmaz.

## Yeni sürüm çıkarma

`main`'e gönder. GitHub'da CI yeşil olunca Render yeni sürümü kendiliğinden yayına alır (`render.yaml` içinde `autoDeployTrigger: checksPass`).

Almazsa Render'da servisin sayfasından **Manual Deploy → Deploy latest commit** seç. Yaklaşık bir dakika sürer. "Deploy a specific commit" otomatik yayını kapatır.

## Yayından sonra dene

- Hazır projeyle girişsiz bir sözlü çöz.
- Giriş yap, küçük bir herkese açık depo bağla, bir sözlü hazırlat. Render günlüğünde maliyeti yazar.
- Çıkış yap, başka hesapla gir: ilk hesabın projesi görünmemeli.

## Harcama sınırları

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `VIVA_EXAMS_PER_DAY` | 3 | Bir kişinin bir günde hazırlatabileceği sözlü |
| `VIVA_EXAM_USD` | 0,05 | Bir sözlünün en yüksek AI maliyeti |
| `VIVA_DAY_USD` | 0,50 | Sitenin bir günlük AI bütçesi |
| `VIVA_TOTAL_USD` | 5 | Sitenin toplam AI bütçesi |
| `VIVA_MACHINE_MINUTES` | 200 | Son 30 günde sanal makinelerin işlemci dakikası. Vercel hesabının tamamına 300 dakika veriyor; dolunca sorular yalnız kod okunarak hazırlanır |

"Anlat" cevabını AI'ın okuması da bu bütçeden ödenir: her okuma için 0,01 $ ayrılır, sonra gerçek tutar yazılır. Sözlü hakkından düşmez; kişi başına günde en fazla 30 okuma (`src/live/spending.ts`).

Değeri değiştirince ondalık için nokta kullan (`0.5`). Bütçe dolunca hazır projeler açık kalır.

## Bu bilgisayarda deneme

Docker ile bir Postgres aç, `.env.example` içindeki "Live site" değerlerini doldur, `PUBLIC_URL=http://localhost:10000` ve `VIVA_SANDBOX=docker` yaz:

```bash
npm run build && npm run start:live
```
