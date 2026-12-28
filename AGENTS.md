# Kod Sözlüsü (code-viva)

AI'ın yazdığı değişiklikten soru sorar; doğru cevabı kodu kapalı ortamda çalıştırarak bulur.

- Neden ve kapsam: `INTENT.md`
- Plan, durum, kararlar: `PROGRESS.md`
- Yayına alma: `DEPLOY.md`

## Komutlar

| İş                           | Komut                      |
| ---------------------------- | -------------------------- |
| Kurulum                      | `npm install`              |
| Geliştirme sunucusu          | `npm run dev`              |
| Yayın sürümü                 | `npm run build && npm start` |
| Kendi projende sözlü         | `npm link`, sonra `viva`   |
| Biçim, tip ve birim testleri | `npm run check`            |
| Docker gerektiren testler    | `npm run test:integration` |

## Klasörler

- `src/core/`: değişikliği uygulama, sandbox, doğrulama kapısı. AI çağırmaz.
- `src/agent/`: soru üreten agent, prompt ve model bağlantısı.
- `src/connector/`: `viva` komutu, yerel sunucu, MCP sunucusu. Tarayıcıdaki izin olmadan kod göndermez.
- `plugin/`: Claude Code eklentisi: `/viva` Skill'i, hook, MCP ayarı. Yalnız `viva` komutunu çağırır.
- `src/exam/`: sözlünün ortak tipleri ve analiz hesabı.
- `src/server/`, `src/db/`: API ve veritabanı. Doğru sonucu cevaptan önce gönderme.
- `src/live/`: canlı site: GitHub girişi, harcama sınırları, sunucu. AI'a gitmeden önce bütçe ayrılır; bu sırayı bozma.
- `web/`: React arayüzü. 3B tahta `web/src/opening/` içinde ve ayrı yüklenir; oradan sayfaya doğrudan import etme.
- `content/`: hazır projelerin doğrulanmış soruları. Sonuçları elle değiştirme. `content/en/` yalnız çeviridir.
- `evals/`: ücretli model ölçümleri, sonuçları `evals/results/` içinde. Çalıştırmadan önce tahmini tutarı söyle, onay al.
- `tests/fixtures/`: üç dilde küçük örnek projeler. İçlerindeki test açıkları bilerek bırakıldı, düzeltme.
- `.claude/hooks/`: `.env` okumayı ve gizli bilgi içeren commit'i engeller.

## Kurallar

- Dosya adları, kod ve yorumlar İngilizce; belgeler Türkçe. Yalnız README iki dilde: `README.md` değişince `README.en.md`'yi de güncelle.
- Sitede görünen her metin iki dilde: `say("Türkçe", "English")` (`src/exam/language.ts`).
- Bir sorunun doğru cevabını asla modele sordurma. Hükmü `src/core/` verir.
- Sınanan kod yalnızca ağı kapalı sandbox'ta çalışır, ana makinede çalışmaz.
- Sandbox'a hiçbir anahtar ya da ortam değişkeni geçirilmez.
- Kütüphane kullanmadan önce güncel belgesine bak.
- Adım bitince `PROGRESS.md`'yi güncelle; işe yaramayanı da yaz.
