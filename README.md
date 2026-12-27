# Kod Sözlüsü

[![Kod Sözlüsü'nün açılış sayfası: tahtada tebeşirle "Tahtaya kalk." yazıyor](docs/cover.jpg)](https://kod-sozlusu.onrender.com)

AI'ın yazdığı kodu göndermeden önce seni kısa bir sözlüye alır. **Soruyu AI sorar, doğru cevabı kodun gerçekten çalıştırılması belirler.**

## Hemen dene

| | Nasıl | Ne gerekir |
|---|---|---|
| **Sitede** | **[kod-sozlusu.onrender.com](https://kod-sozlusu.onrender.com)** | Hazır projeler için hiçbir şey. Kendi herkese açık deponu bağlamak için GitHub girişi |
| **Bilgisayarında** | Aşağıdaki üç komut, sonra terminalde yazan `http://localhost:4600/?anahtar=…` adresi | [Node.js](https://nodejs.org) 22.18+ |

```bash
git clone https://github.com/oguzhanmelez/code-viva.git
```

```bash
cd code-viva
```

```bash
npm install && npm start
```

Son komut bir adres yazar; **adresi olduğu gibi, sonundaki anahtarla birlikte aç.** Anahtar, bilgisayarındaki başka sayfaların siteyi kullanmasını engeller.

Hazır projeler hesap, AI anahtarı ve Docker olmadan çalışır. Kendi projeni bilgisayarında denemek için: [Kendi projende kullan](#kendi-projende-kullan). Site ücretsiz sunucuda durur; bir süredir kimse girmediyse ilk açılış bir dakikayı bulabilir. Site Türkçe ve İngilizcedir.

> **In English:** Code Viva gives you a short oral exam about code an AI wrote, before you ship it. An AI asks the questions; the correct answer comes from really running the code in a closed sandbox. Try it at [kod-sozlusu.onrender.com](https://kod-sozlusu.onrender.com) (switch to EN at the top right), or run the three commands above and open the full address printed in the terminal.

## Tanıtım videosu

İki dakikadan kısa sürede ne yaptığı, sesli ve altyazılı: **[Türkçe](https://github.com/oguzhanmelez/code-viva/releases/download/video/code-viva-tr.mp4)** · **[English](https://github.com/oguzhanmelez/code-viva/releases/download/video/code-viva-en.mp4)**

Videoyu AI hazırladı: sahneler [HyperFrames](https://github.com/heygen-com/hyperframes) ile kuruldu, ekranlar uygulamanın gerçek kayıtları, ses yapay zekâ. Müzik: "Happy Beats / Business Moves", Sascha Ende, [ende.app](https://ende.app) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Efektler: Kenney (CC0).

## Ne sorar

![Sözlü ekranı: solda değişen kod satırı, sağda soru ve kırılan testler](docs/exam.jpg)

GitHub linkini ya da bilgisayarındaki klasörü bağlarsın, neyin sorulacağını seçersin: bir PR, bir commit, projenin bir bölümü ya da henüz göndermediğin değişiklik. Dört tür soru gelir:

- **Nasıl yaptık?** "Kayıtları sayfa sayfa mı getiriyoruz, yoksa hepsini birden mi?" Her sözlü bununla başlar. Kod adı geçmez, ürünü bilen herkes sorabilir. Önce sen anlatırsın, sonra cevabı dayandığı satırlarla görürsün.
- **Ne olur?** "Sınırdan büyük dosya yüklenirse ne olur?" Doğru şıkkı, projenin kodunu çalıştıran küçük bir programın çıktısı belirler.
- **Anlat:** "Sınırı ne, ters giderse ne olur, neden böyle?" Bunu da kendi cümlenle anlatırsın. "Nasıl yaptık?" ve "Anlat" cevaplarını AI yazar; satırların ve sayıların kodda gerçekten bulunduğu denetlenir.
- **Testler görür mü?** "Bu satır böyle değişse bir test kırılır mı?" Sonucu çalışan testler verir. Testi olmayan projede bu tür sorulmaz. Hiçbir testin görmediği bir yer çıkarsa istersen AI o testi yazar; kodunda geçip bozuk hâlinde kırıldığı çalıştırılarak denenmeden sana gösterilmez.

Sözlü bitince projenin sayfasında **"Sorarlarsa"** bölümü açılır: birinin o iş hakkında soracağı şeyler, cevapları ve kodun ilgili satırları.

## Durum

| Parça | Durum |
|---|---|
| Değişikliği kapalı ortamda çalıştırıp doğrulayan çekirdek | Hazır (JavaScript, Python, Go örnek projeleri) |
| Soru üreten agent | Hazır ([10 açık kaynak dosyada ölçüldü](#ölçüm-ai-kendi-sorusunda-ne-kadar-yanılıyor)) |
| Web uygulaması ve analiz | Hazır |
| Bağlayıcı: `viva` komutu, MCP sunucusu, Skill, hook | Hazır (macOS'ta denendi, Windows ve Linux'ta denenmedi) |
| Eksik testi yazma (isteğe bağlı) | Hazır; gerçek model üç açık kaynak projedeki 7 açığın 7'sine çalışan test yazdı ([sonuçlar](evals/results/missing-tests.json)) |
| GitHub linkiyle bağlama | Hazır, yalnız herkese açık depolar |
| Canlı site: GitHub ile giriş, günlük hak, harcama sınırı | Yayında: [kod-sozlusu.onrender.com](https://kod-sozlusu.onrender.com). Canlıda kendi projesinden sözlü henüz denenmedi |
| İngilizce arayüz ve sorular | Hazır; gerçek modelin yazdığı İngilizce sorular henüz denenmedi. `viva` komutunun çıktısı Türkçe |
| Bilgisayardaki puanı canlı siteye aktarma | Yok |

Neden yapıldığı: [INTENT.md](INTENT.md). Plan ve kararlar: [PROGRESS.md](PROGRESS.md). Yayına alma: [DEPLOY.md](DEPLOY.md).

## Kendi projende kullan

Ek olarak Docker'ın açık olması ve bir AI modeli gerekir.

1. İndirdiğin `code-viva` klasöründe `npm install && npm link` çalıştır. Artık `viva` komutu her klasörde çalışır.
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

## Nasıl çalışıyor

```mermaid
flowchart LR
  P[GitHub linki, klasör<br>ya da değişiklik] --> A[Soru agent'ı<br>AI]
  A <-->|"dene"| S[Kapalı ortam<br>Docker / Vercel Sandbox]
  A --> K{Doğrulama kapısı<br>kod}
  S -->|"gerçek sonuç"| K
  K -->|"geçen sorular"| W[Sözlü ve analiz<br>React arayüzü]
  K -->|"geçemeyen"| A
  W <--> D[(Postgres<br>cevaplar, zayıf konular)]
  C[Claude Code<br>MCP, Skill, hook] --> W
```

| Parça | Görevi | Yeri |
|---|---|---|
| Arayüz | Proje bağlama, sözlü, analiz grafikleri | `web/` |
| Soru agent'ı | Kodu okur, küçük değişiklikler dener, soruları yazar | `src/agent/` |
| Doğrulama kapısı ve kapalı ortam | Değişikliği çalıştırır, doğru cevabı belirler, kanıtsız soruyu eler | `src/core/` |
| Veri ve hafıza | Cevaplar, analiz, tekrar takvimi | `src/db/`, `src/exam/` |
| Bağlayıcı | `viva` komutu, yerel sunucu, MCP sunucusu | `src/connector/`, `plugin/` |
| Canlı site | Giriş, günlük hak, harcama sınırı | `src/live/` |

Aynı arayüz iki yerde çalışır: canlı sitede ve kendi bilgisayarında.

## Ölçüm: AI kendi sorusunda ne kadar yanılıyor?

Model her değişiklikten önce sonucu tahmin eder, sonra kod gerçekten çalıştırılır. 26 Aralık 2026, DeepSeek V4.1 Flash, 11 açık kaynak dosya (JavaScript, Python, Go):

| | Sonuç |
|---|---|
| Yanlış tahmin | **90 geçerli değişiklikte 4** (%4) |
| Hep "test kırılır" diyen birinin yanlışı | 90'da 41 |
| Çalıştırılamayan değişiklik | 92'de 2; kapı eledi, soru olmadı |
| Hazırlanan soru | 55'te 50. Bir sözlüde model uzun uzun düşünüp hiç soru yazmadan durdu; ek denemede iki kez daha oldu. Artık hatırlatma alıp sürdürüyor, bu düzeltme gerçek modelle henüz denenmedi |
| Kanıtlanmış test açığı | 23: davranış değişiyor, hiçbir test fark etmiyor |
| Maliyet | Sözlü başına yaklaşık 1 sent |

Doğru cevabı kod verdiği için bu 4 yanlış kullanıcıya ulaşmaz. Tek model, tek koşu; hedef olan 100 değişikliğe 10 eksik. Kayıtlar: [evals/results](evals/results). Ayrıntı: [PROGRESS.md](PROGRESS.md#8-ölçümler).

## Kurs konuları

| Alan | Konu | Nerede |
|---|---|---|
| Context | System prompt | `src/agent/prompt.ts`: soru türüne ve dile göre kurulan yönerge |
| Context | Context engineering | `src/agent/context.ts`: önce değişen kod, sonra onu anan testler; 60.000 karakter bütçe, gizli bilgiler silinir |
| Context | Hafıza | `src/exam/analysis.ts`, `src/server/store.ts`: zayıf konular saklanır, günü gelince yeniden sorulur |
| Action | Agent, agent SDK | `src/agent/question-agent.ts`: AI SDK'nın `ToolLoopAgent`'ı, adım ve para sınırıyla |
| Action | Tool | Aynı yerde `read_file`, `search_code`, `try_mutation`, `probe_behaviour`, `check_claim` |
| Action | MCP | `src/connector/mcp.ts`: sözlü başlatma, cevaplama ve zayıf konular; MCP Inspector ile denendi |
| Action | Skill | `plugin/skills/viva/SKILL.md`: `/viva` |
| Control | Hook | `plugin/hooks/hooks.json`: `git push` öncesi hatırlatma. `.claude/hooks/`: gizli bilgi içeren commit'i engeller |
| Control | Harness | `src/core/verify.ts`, `src/agent/gate.ts`: sonucu iki kez çalıştırıp doğrular, geçemeyen soruyu geri çevirir |
| Control | Observability | Her sözlünün adımları, tokenları, maliyeti ve süresi: `~/.code-viva/traces` |
| **Control (derinleşen)** | **Evaluation** | `evals/`: AI'ın tahminini çalışan kodla karşılaştıran ölçüm |

RAG kullanılmadı: sınanan kod belli, agent gerekeni dosya adı ve metin aramasıyla buluyor.

## Neden bu araçlar

| Araç | Neden |
|---|---|
| Docker, Vercel Sandbox | Yabancı kod ana makinede çalışmamalı; ikisinde de kurulumdan sonra ağ kapanır |
| AI SDK, OpenRouter | Model tek satırla değişir; ölçümde modeller aynı kodla karşılaştırıldı |
| DeepSeek V4.1 Flash | Karşılaştırmada soruları doğru ve netti; 90 değişiklikte 4 yanlış tahmin, sözlü başına yaklaşık 1 sent |
| MCP TypeScript SDK | Sözlü, MCP destekleyen her araçtan başlatılabilsin |
| PGlite, Neon, Drizzle | İkisi de Postgres: bilgisayarda dosya, canlıda sunucu, tek şema |
| Hono, React, Vite | Aynı API ve arayüz iki yerde de çalışır |
| Render | Bir sözlü dakikalar sürüyor ve `git` gerekiyor; işlev tabanlı barındırma yetmedi |

## Kodun nereye gidiyor

- GitHub deposunun bir kopyası bilgisayarına iner. Depoda hiçbir şey değiştirilmez.
- Testler bilgisayarında, ağı kapalı bir Docker kapsayıcısında çalışır.
- Soruları yazan modele değişen dosyalar ve ilgili testler gider; model gerek görürse projenin başka dosyalarını da okuyabilir. `.env` gibi gizli dosyalar ve git'in yok saydıkları gitmez.
- "Anlat" sorusuna kendi cümlenle yazdığın cevap da aynı modele gider; maddeleri ön işaretler, son sözü sen söylersin. Hazır projelerde gitmez.
- Her proje için ilk seferde izin istenir. İzin vermezsen hiçbir şey gönderilmez.
- Kodun dışarı çıkmaması gerekiyorsa `.env` içinde `VIVA_MODEL_URL` ve `VIVA_MODEL` ile kendi modelini kullan (Ollama gibi). Küçük yerel modellerin soru kalitesi ölçülmedi.
- Cevapların `~/.code-viva` klasöründe saklanır.

## Geliştirme

| İş | Komut |
|---|---|
| Geliştirme sunucusu | `npm run dev` |
| Biçim, tip ve birim testleri | `npm run check` |
| Docker gerektiren testler | `npm run test:integration` |

## Kaynaklar

`content/` içindeki kod parçaları [quick-lru](https://github.com/sindresorhus/quick-lru) (MIT), [python-slugify](https://github.com/un33k/python-slugify) (MIT) ve [golang-lru](https://github.com/hashicorp/golang-lru) (MPL-2.0) projelerinden alındı ve kendi lisanslarına tabidir.
