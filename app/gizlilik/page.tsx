import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Wordmark } from '../components/home/HomeShell';

export const metadata: Metadata = {
  title: 'Gizlilik ve Kullanım Koşulları | Dijital Gardırobum',
};

const contact = 'kombinapp.destek@gmail.com';

export default function PrivacyPage() {
  return (
    <main className="shell privacy">
      <header className="masthead">
        <Wordmark />
        <Link href="/" className="privacy-link"><ArrowLeft size={16} />Uygulamaya dön</Link>
      </header>
      <div className="flow">
        <div>
          <p className="eyebrow">Dijital Gardırobum · Beta</p>
          <h1>Gizlilik ve <em>koşullar</em></h1>
        </div>
        <section className="panel flow">
          <h2>Gizlilik Politikası</h2>
          <p>Hesabın için adını ve e-posta adresini saklarız. Şifreyle kaydolursan şifrenin
            tek yönlü özetini tutarız. Oturumunu sürdürebilmek için çerez kullanırız.</p>
          <p><strong>Fotoğraf eklediğinde</strong> görsel tarayıcında sıkıştırılır ve kıyafet
            analizi için Google Gemini API üzerinden işlenir. Fotoğrafın tamamı gönderilir.
            Yüzlerin, belgelerin ve kişisel bilgilerin kadraja girmemesine dikkat et.</p>
          <p>Dolabına eklediğin kıyafetlerin fotoğraflarını Cloudinary’de saklarız.
            Veritabanında görsel kimliğini ve kıyafet özelliklerini tutarız.
            Fotoğraflarını erişim kontrollü imzalı bağlantılarla gösteririz. Bu bağlantılar süre sınırı olmadan
            geçerli olabilir. Bağlantıyı alan kişiler de görseli açabildiği için bağlantıları gizli tut.
            Alışveriş kontrolünde fotoğraf Gemini’ye analiz için gönderilir.
            Yalnızca “Aldım, Dolabıma Ekle” dersen Cloudinary’ye kaydedilir.
            Kombin önerisi için Gemini’ye parça kimlikleri, özellikler, seçtiğin ruh hali
            ve varsa hava durumu bilgisi gönderilir. Bu aşamada fotoğraflar tekrar gönderilmez.</p>
          <p>Konum izni verirsen hava tahmini almak için koordinatların OpenWeather’a iletilir.
            Konum alınamazsa İstanbul tahmini kullanılır. Koordinatlarını dolabına kaydetmeyiz.</p>
          <p><strong>Saklama ve silme.</strong> Dolabın, favorilerin ve giyim geçmişin hesabınla
            birlikte saklanır. Günlük öneri ve kullanım sayaçları yeni kullanımda güncellenir.
            Profil sekmesinde <strong>Hesabımı Sil</strong> işlemini onaylayarak hesabını ve
            uygulama veritabanında hesabına bağlı tüm verileri kalıcı olarak silebilirsin.
            Bir kıyafeti veya hesabını silerken ilgili görselleri Cloudinary’den de sileriz.
            Önbelleklerin güncellenmesi zaman alabilir. Bu işlem geri alınamaz. Hizmet sağlayıcıların kendi işlem kayıtları ayrı saklama
            sürelerine tabi olabilir.</p>
        </section>
        <section className="flow">
          <h2>KVKK Aydınlatma Metni</h2>
          <p>6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında veri sorumlusu
            <strong> Emre Kesim</strong>’dir.</p>
          <p><strong>Toplama yöntemi ve amaç.</strong> Verilerini formlardan, yüklediğin
            dosyalardan, tercih edersen Google ile girişten ve tarayıcının ilettiği teknik
            bilgilerden elektronik ortamda otomatik olarak toplarız.</p>
          <p>Hesap açma, oturum yönetimi, dolap hizmeti, istediğin analizler ve öneriler için
            gerekli bilgileri hizmet sözleşmesinin kurulması veya yerine getirilmesi amacıyla
            işleriz (KVKK m. 5/2-c). Hizmet güvenliği, kullanım sınırlarının uygulanması ve
            kullanımın ölçülmesi için gereken sınırlı verileri temel hak ve özgürlüklerine
            zarar vermeyen meşru menfaat kapsamında işleriz (m. 5/2-f).</p>
          <p><strong>Alıcılar.</strong> Barındırma ve veritabanı sağlayıcıları uygulamayı
            çalıştırmak ve kayıtlarını saklamak için verileri işler. Cloudinary görselleri saklar, boyutlandırır ve cihazına iletir.
            Bu işlem sırasında fotoğrafların yurt dışına aktarılabilir. Google kimlik doğrulama
            ve Gemini analizlerinde, OpenWeather hava tahmininde, Resend şifre sıfırlama
            e-postalarının gönderiminde, Vercel Analytics sayfa kullanımının ölçülmesinde
            görev alır. Bu hizmetler kapsamında veriler yurt dışında işlenebilir.</p>
          <p><strong>Hakların.</strong> KVKK m. 11 uyarınca verilerinin işlenip işlenmediğini
            öğrenebilir, bilgi isteyebilir, işleme amacını ve amaca uygun kullanılıp
            kullanılmadığını sorabilirsin. Yurt içi ve yurt dışındaki alıcıları öğrenebilir,
            yanlış veya eksik bilgilerin düzeltilmesini, yasal koşullar oluştuğunda verilerin
            silinmesini veya yok edilmesini ve bu işlemlerin alıcılara bildirilmesini isteyebilirsin.</p>
          <p>Yalnızca otomatik analiz sonucunda aleyhine bir sonuç doğmasına itiraz edebilir
            ve hukuka aykırı işleme nedeniyle uğradığın zararın giderilmesini talep edebilirsin.</p>
          <p>Başvurunu sistemde kayıtlı e-posta adresinden Emre Kesim’e iletebilirsin.
            Mesajına şifreni veya doğrulama kodunu ekleme.
            <a className="privacy-link" href={`mailto:${contact}`}>{contact}</a>
          </p>
        </section>
        <section className="panel flow">
          <h2>Kullanım Koşulları</h2>
          <p>Yalnızca paylaşma hakkın olan kıyafet fotoğraflarını yükle. Hesap bilgilerini
            koru ve hizmetin kullanım sınırlarını aşmaya çalışma.</p>
          <p>Fotoğraf analizleri ve stil önerileri hatalı olabilir. Kıyafet bilgilerini
            Dolabım sekmesinden kontrol edip düzenleyebilirsin.</p>
          <p>Her hesap günde en fazla 25 fotoğraf analizi, 5 kombin oluşturma, 2 manuel
            yenileme ve 3 alışveriş kontrolü başlatabilir. Yoğunluk durumunda ortak hizmet
            sınırına daha erken ulaşılabilir. İşleme alınan istekler başarısız olsa da sayılabilir.
            Günün ilk otomatik önerisi ve kayıtlı öneriyi görüntülemek yenileme hakkını kullanmaz.
            Hakların Türkiye saatiyle gece yarısında yenilenir.</p>
        </section>
      </div>
    </main>
  );
}
