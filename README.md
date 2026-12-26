# Kod Sözlüsü

> **Durum:** Geliştiriliyor. Aşağıda yalnızca bugün çalışan kısımlar "hazır" diye yazar.

AI'ın yazdığı kodu göndermeden önce seni kısa bir sözlüye alır. **Soruyu AI sorar, doğru cevabı kodun gerçekten çalıştırılması belirler.**

GitHub linkini ya da bilgisayarındaki klasörü bağlarsın, neyin sorulacağını seçersin: bir PR, bir commit, projenin bir bölümü ya da henüz göndermediğin değişiklik. Dört tür soru gelir:

- **Nasıl yaptık?** "Kayıtları sayfa sayfa mı getiriyoruz, yoksa hepsini birden mi?" Her sözlü bununla başlar. Kod adı geçmez, ürünü bilen herkes sorabilir. Önce sen anlatırsın, sonra cevabı dayandığı satırlarla görürsün.
- **Ne olur?** "Sınırdan büyük dosya yüklenirse ne olur?" Doğru şıkkı, projenin kodunu çalıştıran küçük bir programın çıktısı belirler.
- **Anlat:** "Sınırı ne, ters giderse ne olur, neden böyle?" Bunu da kendi cümlenle anlatırsın. "Nasıl yaptık?" ve "Anlat" cevaplarını AI yazar; satırların ve sayıların kodda gerçekten bulunduğu denetlenir.
- **Testler görür mü?** "Bu satır böyle değişse bir test kırılır mı?" Sonucu çalışan testler verir. Testi olmayan projede bu tür sorulmaz.

Sözlü bitince projenin sayfasında **"Sorarlarsa"** bölümü açılır: birinin o iş hakkında soracağı şeyler, cevapları ve kodun ilgili satırları.

| Parça | Durum |
|---|---|
| Değişikliği kapalı ortamda çalıştırıp doğrulayan çekirdek | Hazır (JavaScript, Python, Go örnek projeleri) |
| Soru üreten agent | Hazır (üç gerçek projede denendi) |
| Web uygulaması ve analiz | Hazır |
| Bağlayıcı: `viva` komutu, MCP sunucusu, Skill, hook | Hazır (macOS'ta denendi, Windows ve Linux'ta denenmedi) |
| GitHub linkiyle bağlama | Hazır, yalnız herkese açık depolar |
| Canlı site: GitHub ile giriş, günlük hak, harcama sınırı | Yayında: [kod-sozlusu.onrender.com](https://kod-sozlusu.onrender.com). Canlıda kendi projesinden sözlü henüz denenmedi |
| İngilizce arayüz ve sorular | Hazır; gerçek modelin yazdığı İngilizce sorular henüz denenmedi. `viva` komutunun çıktısı Türkçe |
| Bilgisayardaki puanı canlı siteye aktarma | Yok |

Neden yapıldığı: [INTENT.md](INTENT.md). Plan ve kararlar: [PROGRESS.md](PROGRESS.md). Yayına alma: [DEPLOY.md](DEPLOY.md).

## Hazır projelerle dene

Node 22.18+ yeter. Hesap, AI anahtarı ve Docker gerekmez.

```bash
npm install && npm start
```

Sonra http://localhost:4600 adresini aç.

## Kendi projende kullan

Ek olarak Docker'ın açık olması ve bir AI modeli gerekir.

1. `npm install && npm link` çalıştır. Artık `viva` komutu her klasörde çalışır.
2. `.env.example` dosyasını `.env` adıyla kopyala, OpenRouter anahtarını yaz.
3. `viva open` yaz, açılan sayfaya GitHub linkini ya da klasörün yolunu yapıştır.

Sayfa açmadan, değişiklik yaptığın klasörde yalnız `viva` da yazabilirsin. `viva`, henüz göndermediğin kod değişikliğini bulur, tarayıcıda ilk kez izin ister ve soruları hazırlar. Bu birkaç dakika sürer.

| Komut | Ne yapar |
|---|---|
| `viva` | Gönderilmemiş bütün değişiklikten sözlü başlatır |
| `viva src/cart.ts` | Yalnız bu dosyadan sorar |
| `viva --base main` | Seçtiğin git sürümüyle karşılaştırır |
| `viva open` | Arayüzü ve analizi açar |
| `viva stop` | Arka plandaki yerel sunucuyu kapatır (iki saat kullanılmazsa kendisi kapanır) |

**Claude Code ile:** Aşağıdaki iki komuttan sonra `/viva` yazarak sözlüyü sohbette çözebilirsin. `git push` öncesinde sözlüsü yapılmamış kod varsa hatırlatır, göndermeyi durdurmaz.

```bash
claude plugin marketplace add .
```

```bash
claude plugin install code-viva@code-viva
```

MCP destekleyen başka araçlarda sunucu komutu `viva mcp`.

**Proje kapalı ortamda kurulamazsa** ya da test komutu bulunamazsa sözlü yine olur, ama sorular azalır ve ekranda nedeni yazar. Tam sözlü için projene `viva.json` ekle:

```json
{ "image": "ruby:3.4", "install": "bundle install", "test": "bundle exec rake test" }
```

Testler internetsiz ve 2 GB bellekle çalışır. Uzun süren testleri `test` komutunun dışında bırak.

## Kodun nereye gidiyor

- GitHub deposunun bir kopyası bilgisayarına iner. Depoda hiçbir şey değiştirilmez.
- Testler bilgisayarında, ağı kapalı bir Docker kapsayıcısında çalışır.
- Soruları yazan modele değişen dosyalar ve ilgili testler gider; model gerek görürse projenin başka dosyalarını da okuyabilir. `.env` gibi gizli dosyalar ve git'in yok saydıkları gitmez.
- Her proje için ilk seferde izin istenir. İzin vermezsen hiçbir şey gönderilmez.
- Kodun dışarı çıkmaması gerekiyorsa `.env` içinde `VIVA_MODEL_URL` ve `VIVA_MODEL` ile kendi modelini kullan (Ollama gibi). Küçük yerel modellerin soru kalitesi ölçülmedi.
- Cevapların `~/.code-viva` klasöründe kalır.

## Geliştirme

| İş | Komut |
|---|---|
| Geliştirme sunucusu | `npm run dev` |
| Biçim, tip ve birim testleri | `npm run check` |
| Docker gerektiren testler | `npm run test:integration` |

## Kaynaklar

`content/` içindeki kod parçaları [quick-lru](https://github.com/sindresorhus/quick-lru) (MIT), [python-slugify](https://github.com/un33k/python-slugify) (MIT) ve [golang-lru](https://github.com/hashicorp/golang-lru) (MPL-2.0) projelerinden alındı ve kendi lisanslarına tabidir.
