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

registerBundledLocalAssets({
  // Tecno Spark 50C bundled photography fallbacks (backup for /images/tecno_spark_*.jpg)
  'tecno_spark_black_1795262250150.jpg': tecnoSparkBlackImg,
  'tecno_spark_gray_1795262247676.jpg': tecnoSparkGrayImg,
  'tecno_spark_burgundy_1795262248491.jpg': tecnoSparkBurgundyImg,
  'tecno_spark_orange_1795262248472.jpg': tecnoSparkOrangeImg,

  // Category banner photography bundled by Vite
  'cat_banner_phones_1794926015025.jpg': phonesBannerImg,
  'cat_banner_laptops_1794926015514.jpg': laptopsBannerImg,
  'cat_banner_audio_1794926015357.jpg': audioBannerImg,
  'cat_banner_wearables_1794926014940.jpg': wearablesBannerImg,
  'cat_banner_power_gadgets_1794926015997.jpg': powerBannerImg,
  'cat_banner_smart_home_1794926016257.jpg': smartHomeBannerImg,

  // Theme aliases for category-aware fallbacks
  'theme:phones': phonesBannerImg,
  'theme:laptops': laptopsBannerImg,
  'theme:audio': audioBannerImg,
  'theme:wearables': wearablesBannerImg,
  'theme:power': powerBannerImg,
  'theme:smarthome': smartHomeBannerImg,
});
