import { registerBundledLocalAssets } from './localAssetRecovery';

import tecnoSparkBlackImg from '../assets/images/tecno_spark_black_1795262250150.jpg';
import tecnoSparkGrayImg from '../assets/images/tecno_spark_gray_1795262247676.jpg';
import tecnoSparkBurgundyImg from '../assets/images/tecno_spark_burgundy_1795262248491.jpg';
import tecnoSparkOrangeImg from '../assets/images/tecno_spark_orange_1795262248472.jpg';

import phonesBannerImg from '../assets/images/cat_banner_phones_1794926015025.jpg';
import laptopsBannerImg from '../assets/images/cat_banner_laptops_1794926015514.jpg';
import audioBannerImg from '../assets/images/cat_banner_audio_1794926015357.jpg';
import wearablesBannerImg from '../assets/images/cat_banner_wearables_1794926014940.jpg';
import powerBannerImg from '../assets/images/cat_banner_power_gadgets_1794926015997.jpg';
import smartHomeBannerImg from '../assets/images/cat_banner_smart_home_1794926016257.jpg';

import flagshipPhoneImg from '../assets/images/flagship_phone_studio_1796822590299.jpg';
import proLaptopImg from '../assets/images/pro_laptop_studio_1796822590428.jpg';
import ancHeadphonesImg from '../assets/images/anc_headphones_studio_1796822590636.jpg';
import smartwatchUltraImg from '../assets/images/smartwatch_ultra_studio_1796822591377.jpg';
import ganPowerbankImg from '../assets/images/gan_powerbank_studio_1796822590757.jpg';

registerBundledLocalAssets({
  // Tecno Spark 50C bundled photography fallbacks (backup for /images/tecno_spark_*.jpg)
  'tecno_spark_black_1795262250150.jpg': tecnoSparkBlackImg,
  'tecno_spark_gray_1795262247676.jpg': tecnoSparkGrayImg,
  'tecno_spark_burgundy_1795262248491.jpg': tecnoSparkBurgundyImg,
  'tecno_spark_orange_1795262248472.jpg': tecnoSparkOrangeImg,

  // Category banner photography bundled by Vite (backup for /images/cat_banner_*.jpg)
  'cat_banner_phones_1794926015025.jpg': phonesBannerImg,
  'cat_banner_laptops_1794926015514.jpg': laptopsBannerImg,
  'cat_banner_audio_1794926015357.jpg': audioBannerImg,
  'cat_banner_wearables_1794926014940.jpg': wearablesBannerImg,
  'cat_banner_power_gadgets_1794926015997.jpg': powerBannerImg,
  'cat_banner_smart_home_1794926016257.jpg': smartHomeBannerImg,

  // Studio product photography bundled by Vite (backup for /images/*_studio_*.jpg)
  'flagship_phone_studio_1796822590299.jpg': flagshipPhoneImg,
  'pro_laptop_studio_1796822590428.jpg': proLaptopImg,
  'anc_headphones_studio_1796822590636.jpg': ancHeadphonesImg,
  'smartwatch_ultra_studio_1796822591377.jpg': smartwatchUltraImg,
  'gan_powerbank_studio_1796822590757.jpg': ganPowerbankImg,

  // Theme aliases for category-aware banner fallbacks
  'theme:phones': phonesBannerImg,
  'theme:laptops': laptopsBannerImg,
  'theme:audio': audioBannerImg,
  'theme:wearables': wearablesBannerImg,
  'theme:power': powerBannerImg,
  'theme:smarthome': smartHomeBannerImg,

  // Studio aliases for product fallbacks
  'studio:phones': flagshipPhoneImg,
  'studio:laptops': proLaptopImg,
  'studio:audio': ancHeadphonesImg,
  'studio:wearables': smartwatchUltraImg,
  'studio:power': ganPowerbankImg,
  'studio:smarthome': smartHomeBannerImg,
});
