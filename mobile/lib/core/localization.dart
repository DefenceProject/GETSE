import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

class AppLocalizations {
  final Locale locale;
  AppLocalizations(this.locale);

  static AppLocalizations? of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations);
  }

  static const LocalizationsDelegate<AppLocalizations> delegate = _AppLocalizationsDelegate();

  static final Map<String, Map<String, String>> _localizedValues = {
    'en': {
      'title': 'GETSE',
      'subtitle': 'Ethiopian Digital Library',
      'welcome_back': 'Welcome Back',
      'create_account': 'Create Account',
      'signin_prompt': 'Sign in to your GETSE account',
      'join_prompt': 'Join thousands of Ethiopian readers & authors',
      'username': 'Username',
      'email': 'Email',
      'password': 'Password',
      'role_prompt': 'I am a...',
      'reader': 'Reader',
      'author': 'Author',
      'login': 'LOGIN',
      'register': 'REGISTER',
      'has_account': 'Already have an account? Login',
      'no_account': "Don't have an account? Register",
      'username_required': 'Username required',
      'email_required': 'Email required',
      'password_length': 'Min 6 characters',
      'api_config': 'API Configuration',
      'server_settings': 'Server Settings',
      'my_library': 'My Library',
      'my_books': 'My Books',
      'recommended': 'Recommended',
      'library_empty': 'Your library is empty.',
      'library_empty_desc': 'Purchase books to add them here.',
      'no_recommendations': 'No recommendations yet.',
      'no_recommendations_desc': 'Purchase more books to get personalized suggestions!',
      'read_offline': 'Read Offline',
      'download': 'Download',
      'offline_mode': 'Offline mode: Showing downloaded books only.',
      'cancel': 'Cancel',
      'save': 'Save',
      'reset_default': 'Reset to Default',
      'base_url': 'Base URL',
      'server_url_reset': 'Server URL reset to platform default.',
      'server_url_updated': 'Server URL updated:',
      'url_start_error': 'URL must start with http:// or https://',
      'server_url_prompt': 'Enter the backend API server base URL:',
      'server_url_note': 'Note: If using a physical Android device, use your host machine\'s IP (e.g. http://192.168.x.x:5000/api).',

      // Book Details, Ratings & Reviews
      'book_details': 'Book Details',
      'read_now': 'Read Now',
      'buy_now': 'Buy Book',
      'price_etb': 'ETB',
      'reviews': 'Reviews & Ratings',
      'write_review': 'Write a Review',
      'your_rating': 'Your Rating',
      'share_thought': 'Share your thoughts about this book...',
      'submit_review': 'Submit Review',
      'verified_reader': 'Verified Reader',
      'no_reviews_yet': 'No reviews yet.',
      'be_first_to_review': 'Be the first to share your thoughts!',
      'eipa_certified': 'EIPA Certified',
      'report_copyright': 'Report Copyright Issue',
      'report_title': 'Report Copyright Infringement',
      'report_reason': 'Reason for Report',
      'report_details': 'Detailed description',
      'report_submit': 'Submit Report',
      'report_success': 'Report submitted successfully. Thank you for protecting authors!',
      'report_reason_plagiarism': 'Plagiarized content',
      'report_reason_unauthorized': 'Unauthorized distribution',
      'report_reason_eipa': 'Invalid / forged EIPA certificate',
      'report_reason_other': 'Other copyright violation',

      // Payment Flow
      'checkout': 'Complete Payment',
      'payment_method': 'Select Payment Method',
      'telebirr': 'Telebirr',
      'telebirr_desc': 'Fast mobile checkout via Ethio Telecom',
      'cbe_birr': 'CBE Birr',
      'cbe_birr_desc': 'Commercial Bank of Ethiopia Mobile Banking',
      'phone_number': 'Telebirr Phone Number',
      'enter_phone': '09XXXXXXXX or 07XXXXXXXX',
      'cbe_account': 'CBE Account Number',
      'enter_cbe_account': '1000XXXXXXXXX',
      'pin_prompt': 'Enter 4-digit PIN to confirm payment',
      'confirm_payment': 'Pay',
      'payment_success': 'Payment Successful!',
      'payment_successful_msg': 'Your purchase is confirmed. The book has been added to your library.',
      'open_book': 'Open Book in Reader',
      'transaction_ref': 'Transaction Reference',

      // Reader Tools
      'theme': 'Reading Theme',
      'light_theme': 'Light',
      'dark_theme': 'Dark',
      'sepia_theme': 'Sepia',
      'jump_to_page': 'Jump to Page',
      'page': 'Page',
      'go_to_page': 'Go',
      'progress': 'Progress',

      // Help & User Guide
      'help_center': 'Help & Support',
      'help_guide_title': 'Reader Guide & Help Center',
      'faq_reading_title': 'How to Read & Download Books?',
      'faq_reading_desc': 'Once purchased, books appear in "My Books". Tap "Download" to save encrypted files locally for offline reading anytime.',
      'faq_payment_title': 'How to Top Up Tokens via Chapa (Telebirr / CBE)?',
      'faq_payment_desc': '1 ETB = 1 GETSE Token. Open your Wallet, choose Telebirr or CBE Birr, complete payment on Chapa Hosted Checkout, then tap "I Paid on Chapa — Verify Deposit".',
      'faq_withdraw_title': 'How Do Authors Withdraw Earnings?',
      'faq_withdraw_desc': 'Authors earn 93% of every paid book sale. Open Author Dashboard → Payouts, save your CBE Bank & Telebirr accounts, and submit a withdrawal request.',
      'faq_copyright_title': 'What is EIPA Certification?',
      'faq_copyright_desc': 'EIPA (Ethiopian Intellectual Property Authority) certification guarantees that the book is genuine and registered with legal copyright protection.',
      'faq_reporting_title': 'How to Report Copyright Violations?',
      'faq_reporting_desc': 'If you notice counterfeit or stolen literature, use the "Report Copyright Issue" button under any book to notify our compliance team immediately.',
    },
    'am': {
      'title': 'ግጥሴ',
      'subtitle': 'የኢትዮጵያ ዲጂታል ቤተ-መጻሕፍት',
      'welcome_back': 'እንኳን ደህና መጡ',
      'create_account': 'አዲስ መለያ ፍጠር',
      'signin_prompt': 'ወደ ግጥሴ መለያዎ ይግቡ',
      'join_prompt': 'ሺዎችን የሚቆጠሩ ኢትዮጵያውያን አንባቢዎችን እና ደራሲዎችን ይቀላቀሉ',
      'username': 'የተጠቃሚ ስም',
      'email': 'ኢሜይል',
      'password': 'የይለፍ ቃል',
      'role_prompt': 'እኔ...',
      'reader': 'አንባቢ ነኝ',
      'author': 'ደራሲ ነኝ',
      'login': 'ግባ',
      'register': 'ተመዝገብ',
      'has_account': 'ቀድሞውኑ መለያ አለዎት? ይግቡ',
      'no_account': 'መለያ የለዎትም? ይመዝገቡ',
      'username_required': 'የተጠቃሚ ስም ያስፈልጋል',
      'email_required': 'ኢሜይል ያስፈልጋል',
      'password_length': 'ቢያንስ 6 ቁምፊዎች',
      'api_config': 'የኤፒአይ ቅንጅት',
      'server_settings': 'የአገልጋይ ቅንብሮች',
      'my_library': 'የእኔ ቤተ-መጽሐፍት',
      'my_books': 'የእኔ መጻሕፍት',
      'recommended': 'የሚመከሩ',
      'library_empty': 'ቤተ-መጽሐፍትዎ ባዶ ነው።',
      'library_empty_desc': 'ለመጀመር መጻሕፍትን ይግዙ።',
      'no_recommendations': 'ምንም ምክሮች የሉም።',
      'no_recommendations_desc': 'የግል ምክሮችን ለማግኘት ተጨማሪ መጻሕፍትን ይግዙ!',
      'read_offline': 'ከመስመር ውጭ አንብብ',
      'download': 'አውርድ',
      'offline_mode': 'ከመስመር ውጭ ሁነታ፡ የወረዱ መጻሕፍት ብቻ ይታያሉ',
      'cancel': 'ሰርዝ',
      'save': 'አስቀምጥ',
      'reset_default': 'ወደ ነባሪ መልስ',
      'base_url': 'የአገልጋይ ዩአርኤል',
      'server_url_reset': 'የአገልጋይ ዩአርኤል ወደ መድረክ ነባሪ ተመልሷል።',
      'server_url_updated': 'የአገልጋይ ዩአርኤል ተዘምኗል፡',
      'url_start_error': 'ዩአርኤል በ http:// ወይም https:// መጀመር አለበት',
      'server_url_prompt': 'የጀርባ ኤፒአይ አገልጋይ ዋና ዩአርኤልን ያስገቡ፡',
      'server_url_note': 'ማስታወሻ፡ እውነተኛ አንድሮይድ ስልክ የሚጠቀሙ ከሆነ የኮምፒተርዎን አይፒ ይጠቀሙ (ለምሳሌ http://192.168.x.x:5000/api)።',

      // Book Details, Ratings & Reviews
      'book_details': 'የመጽሐፍ ዝርዝር',
      'read_now': 'አሁን አንብብ',
      'buy_now': 'መጽሐፉን ግዛ',
      'price_etb': 'ብር',
      'reviews': 'ደረጃ እና አስተያየቶች',
      'write_review': 'አስተያየት ይጻፉ',
      'your_rating': 'የእርስዎ ደረጃ',
      'share_thought': 'ስለ መጽሐፉ ያለዎትን አስተያየት ያጋሩ...',
      'submit_review': 'አስተያየት ላክ',
      'verified_reader': 'የተረጋገጠ አንባቢ',
      'no_reviews_yet': 'እስካሁን ምንም አስተያየት የለም።',
      'be_first_to_review': 'የመጀመሪያው አስተያየት ሰጪ ይሁኑ!',
      'eipa_certified': 'በኢ.አ.ን.ባ የተረጋገጠ',
      'report_copyright': 'የቅጂ መብት ጥሰት ሪፖርት አድርግ',
      'report_title': 'የቅጂ መብት ጥሰት ሪፖርት',
      'report_reason': 'የሪፖርቱ ምክንያት',
      'report_details': 'ዝርዝር ማብራሪያ',
      'report_submit': 'ሪፖርት ላክ',
      'report_success': 'ሪፖርትዎ ደርሷል። የደራሲያን መብት ስለጠበቁ እናመሰግናለን!',
      'report_reason_plagiarism': 'የተሰረቀ/የተኮረጀ ይዘት',
      'report_reason_unauthorized': 'ያለፈቃድ የተሰራጨ',
      'report_reason_eipa': 'የተጭበረበረ የኢ.አ.ን.ባ ሰርተፍኬት',
      'report_reason_other': 'ሌላ የቅጂ መብት ጥሰት',

      // Payment Flow
      'checkout': 'ክፍያ ፈጽም',
      'payment_method': 'የክፍያ ዘዴ ይምረጡ',
      'telebirr': 'ቴሌብር',
      'telebirr_desc': 'በኢትዮ ቴሌኮም ፈጣን የሞባይል ክፍያ',
      'cbe_birr': 'ሲቢኢ ብር',
      'cbe_birr_desc': 'የኢትዮጵያ ንግድ ባንክ ሞባይል ባንኪንግ',
      'phone_number': 'የቴሌብር ስልክ ቁጥር',
      'enter_phone': '09XXXXXXXX ወይም 07XXXXXXXX',
      'cbe_account': 'የንግድ ባንክ የሂሳብ ቁጥር',
      'enter_cbe_account': '1000XXXXXXXXX',
      'pin_prompt': 'ክፍያውን ለማረጋገጥ ባለ 4 አሃዝ ፒን (PIN) ያስገቡ',
      'confirm_payment': 'ክፈል',
      'payment_success': 'ክፍያው ተሳክቷል!',
      'payment_successful_msg': 'ግዢዎ ተረጋግጧል። መጽሐፉ ወደ ቤተ-መጽሐፍትዎ ገብቷል።',
      'open_book': 'መጽሐፉን ክፈት',
      'transaction_ref': 'የትራንዛክሽን ቁጥር',

      // Reader Tools
      'theme': 'የንባብ ገጽታ',
      'light_theme': 'ነጭ ገጽታ',
      'dark_theme': 'ጥቁር ገጽታ',
      'sepia_theme': 'ሴፒያ ገጽታ',
      'jump_to_page': 'ወደ ገጽ ሂድ',
      'page': 'ገጽ',
      'go_to_page': 'ሂድ',
      'progress': 'የንባብ ደረጃ',

      // Help & User Guide
      'help_center': 'እርዳታ እና ድጋፍ',
      'help_guide_title': 'የአንባቢዎች መመሪያ እና እርዳታ',
      'faq_reading_title': 'መጽሐፍትን እንዴት ማንበብ እና ማውረድ ይቻላል?',
      'faq_reading_desc': 'ከተገዙ በኋላ መጻሕፍት "የእኔ መጻሕፍት" ውስጥ ይታያሉ። "አውርድ" የሚለውን በመንካት ያለ ኢንተርኔት ለማንበብ ማስቀመጥ ይችላሉ።',
      'faq_payment_title': 'በቻፓ (ቴሌብር / ሲቢኢ ብር) ቶከን እንዴት መሙላት ይቻላል?',
      'faq_payment_desc': '1 ብር = 1 GETSE ቶከን። ዋሌትዎን ይክፈቱ፣ ቴሌብር ወይም ሲቢኢ ብር ይምረጡ፣ በ Chapa Hosted Checkout ክፍያውን ከጨረሱ በኋላ "Verify" የሚለውን ይንኩ።',
      'faq_withdraw_title': 'ደራሲዎች ገቢያቸውን እንዴት ያወጣሉ?',
      'faq_withdraw_desc': 'ደራሲዎች ከእያንዳንዱ ሽያጭ 93% ያገኛሉ። Author Dashboard → Payouts ውስጥ የ CBE እና Telebirr ሂሳብዎን ካስቀመጡ በኋላ የማውጣት ጥያቄ ይላኩ።',
      'faq_copyright_title': 'የኢ.አ.ን.ባ ማረጋገጫ ምንድን ነው?',
      'faq_copyright_desc': 'የኢ.አ.ን.ባ (የኢትዮጵያ አእምሯዊ ንብረት ባለስልጣን) ሰርተፍኬት መጽሐፉ ህጋዊ እና ኦሪጅናል የቅጂ መብት ጥበቃ ያለው መሆኑን ያረጋግጣል።',
      'faq_reporting_title': 'የቅጂ መብት ጥሰትን እንዴት ሪፖርት ማድረግ ይቻላል?',
      'faq_reporting_desc': 'የተሰረቀ ወይም የተጭበረበረ መጽሐፍ ካዩ፣ ከመጽሐፉ ስር ያለውን "የቅጂ መብት ጥሰት ሪፖርት አድርግ" ቁልፍ በመጠቀም ለቡድናችን ማሳወቅ ይችላሉ።',
    },
  };

  String translate(String key) {
    return _localizedValues[locale.languageCode]?[key] ?? _localizedValues['en']?[key] ?? key;
  }
}

class _AppLocalizationsDelegate extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) {
    return ['en', 'am'].contains(locale.languageCode);
  }

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(AppLocalizations(locale));
  }

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}
