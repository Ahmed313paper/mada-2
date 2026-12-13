import { AppLanguage, SortField } from '../types/media';

export interface Translations {
  appBrand: string;
  mirvaEcosystem: string;
  mirvaName: string;
  tabs: {
    video: string;
    music: string;
    settings: string;
  };
  headerActions: {
    webStream: string;
    sort: string;
    scanImport: string;
    installCenter: string;
    backToFolders: string;
    search: string;
  };
  video: {
    foldersTitle: string;
    pinnedSection: string;
    allFolders: string;
    videosCount: (n: number) => string;
    emptyTitle: string;
    emptySubtitle: string;
    importDirectBtn: string;
    streamDirectBtn: string;
    openFolder: string;
    folderOptions: string;
    pinFolderTitle: string;
    pinFolderSubtitle: string;
    unpinFolder: string;
    pinnedBadge: string;
    choosePinColor: string;
    playVideo: string;
    resumeLabel: string;
    dismissResume: string;
    noVideosInFolder: string;
    sampleBadge: string;
    streamBadge: string;
    newBadge: string;
    lastWatchedBadge: string;
  };
  playlists: {
    chipLabel: string;
    addToPlaylist: string;
    addModalTitle: string;
    addModalSubtitle: (n: number) => string;
    existingPlaylists: string;
    newPlaylistLabel: string;
    newPlaylistPlaceholder: string;
    createAndAdd: string;
    createEmptyBtn: string;
    managerTitle: string;
    managerSubtitle: string;
    emptyPlaylists: string;
    playSequential: string;
    renamePlaylist: string;
    deletePlaylist: string;
    deletePlaylistConfirm: string;
    moveUp: string;
    moveDown: string;
    removeFromPlaylist: string;
    addedToast: (name: string) => string;
    itemsCount: (n: number) => string;
    nextInPlaylist: string;
    prevInPlaylist: string;
  };
  fileManager: {
    selectedCount: (n: number) => string;
    selectAll: string;
    cancel: string;
    rename: string;
    moveToFolder: string;
    copy: string;
    pasteHere: (n: number) => string;
    clearClipboard: string;
    pinHighlight: string;
    deleteAction: string;
    details: string;
    renameFolderTitle: string;
    renameVideoTitle: string;
    renameAudioTitle: string;
    renamePlaceholder: string;
    saveBtn: string;
    moveTitle: string;
    moveSubtitle: (n: number) => string;
    existingFolders: string;
    newFolderLabel: string;
    newFolderPlaceholder: string;
    createAndMove: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: (n: number, isFolders: boolean, isAudio?: boolean) => string;
    confirmDeleteBtn: string;
    detailsTitle: string;
    detailName: string;
    detailPath: string;
    detailType: string;
    detailDuration: string;
    detailSize: string;
    detailDate: string;
    detailItemsCount: string;
    copySuffix: string;
    copiedToast: (n: number) => string;
  };
  sortModal: {
    title: string;
    fieldLabel: string;
    directionLabel: string;
    fields: Record<SortField, string>;
    asc: string;
    desc: string;
    apply: string;
  };
  streamModal: {
    title: string;
    subtitle: string;
    urlLabel: string;
    urlPlaceholder: string;
    titleLabel: string;
    titlePlaceholder: string;
    playNow: string;
    cancel: string;
    errors: {
      empty: string;
      invalid_protocol: string;
      malformed: string;
    };
  };
  importModal: {
    title: string;
    subtitleNative: string;
    subtitleWeb: string;
    rescanDevice: string;
    pickFiles: string;
    pickFolder: string;
    restoreSamples: string;
    scanning: string;
    scanSuccess: (count: number) => string;
    folderNotSupported: string;
    close: string;
  };
  player: {
    close: string;
    minimizeToAudio: string;
    speed: string;
    subtitlesOn: string;
    subtitlesOff: string;
    subtitleSampleLine: string;
    play: string;
    pause: string;
    seekBack: string;
    seekForward: string;
    streamError: string;
    lockScreen: string;
    unlockScreen: string;
    screenLockedHint: string;
    rotateScreen: string;
    portraitMode: string;
    landscapeMode: string;
    aspectFit: string;
    aspectFill: string;
    aspectStretch: string;
    aspectCrop: string;
    resetZoom: string;
    volumeLabel: string;
    brightnessLabel: string;
    boostActive: string;
    subtitleSettings: string;
    loadSubtitleFile: string;
    subtitleFontSize: string;
    subtitleOffset: string;
    subtitleLoaded: (count: number) => string;
    subtitleClear: string;
    gestureSettingsBtn: string;
    bgAndPipBtn: string;
    pipStart: string;
    pipExit: string;
    pipUnsupported: string;
    audioBoostBtn: string;
    audioBoostTitle: string;
    audioDelayLabel: string;
    audioDelayHint: string;
    speedTitle: string;
    longPressBoostHint: (speed: number) => string;
    subtitleBackdropLabel: string;
    resetOffset: string;
    headsetPausedToast: string;
    prevSmart: string;
    nextItem: string;
    moreBtn: string;
    moreTitle: string;
    playbackInfo: string;
    sleepTimer: string;
    sleepTimerOff: string;
    sleepTimerMins: (mins: number) => string;
    sleepTimerEnded: string;
    quickRowToggle: string;
    eqBtn: string;
    openStreamQuick: string;
    resolutionLabel: string;
    formatLabel: string;
    drawerTitle: string;
    drawerDeleteNext: string;
    deleteNextConfirmPrompt: string;
    confirmYes: string;
    confirmNo: string;
    drawerPlaylists: string;
    drawerSpeedFF: string;
    drawerAspect: string;
    drawerWebStream: string;
    drawerBookmark: string;
    drawerSleep: string;
    drawerInfo: string;
    drawerMore: string;
    drawerShare: string;
    drawerEq: string;
    drawerRotate: string;
    drawerReset: string;
    shortcutsBarLabel: string;
    keepScreenOnLabel: string;
    sleepEndOfVideo: string;
    bookmarkTitle: string;
    bookmarkPlaceholder: string;
    addBookmarkBtn: string;
    noBookmarks: string;
    savedBookmarkToast: string;
    resetDoneToast: string;
    shareCopiedToast: string;
    folderPathLabel: string;
    sizeLabel: string;
    activeTrackLabel: string;
    backToDrawer: string;
  };
  music: {
    title: string;
    subtitle: string;
    tracksCount: (n: number) => string;
    playAll: string;
    shuffleAll: string;
    emptyTitle: string;
    emptySubtitle: string;
    playInMini: string;
    nowPlaying: string;
    subTabs: {
      all: string;
      folders: string;
      artists: string;
      playlists: string;
      favorites: string;
    };
    favoriteAdd: string;
    favoriteRemove: string;
    openStudio: string;
    emptyFavorites: string;
    emptyPlaylists: string;
    trackOptions: string;
    trimAction: string;
    queueTitle: string;
    emptyQueue: string;
    sleepEndOfTrack: string;
    seekBack10: string;
    seekForward10: string;
    shuffleToggle: string;
    repeatOff: string;
    repeatAll: string;
    repeatOne: string;
    nowPlayingModes: {
      song: string;
      lyrics: string;
    };
    studioSheets: {
      eq: string;
      speedLoop: string;
      trimmer: string;
    };
    studio: {
      title: string;
      tabs: {
        player: string;
        mixer: string;
        lyrics: string;
        trimmer: string;
      };
      speedLabel: string;
      abLoop: string;
      setA: string;
      setB: string;
      clearAB: string;
      eqTitle: string;
      presets: {
        normal: string;
        deep_bass: string;
        lecture_clarity: string;
        surround: string;
        custom: string;
      };
      bassBoost: string;
      stereoBalance: string;
      panLeft: string;
      panCenter: string;
      panRight: string;
      preamp: string;
      resetDsp: string;
      lyricsTitle: string;
      loadLyricsFile: string;
      lyricsHint: string;
      noLyrics: string;
      trimmerTitle: string;
      trimStart: string;
      trimEnd: string;
      trimDuration: string;
      previewSelection: string;
      exportWav: string;
      exporting: string;
      exportReady: string;
    };
  };
  miniPlayer: {
    backgroundVideo: string;
    audioTrack: string;
    expand: string;
    close: string;
  };
  settings: {
    quickThemeToggle: string;
    backToSettings: string;
    backExitToast: string;
    categories: {
      playback: string;
      recycleBin: string;
      appearance: string;
      data: string;
      dataSub: string;
      about: string;
      aboutSub: string;
      appVersionLabel: string;
      privacyBadge: string;
    };
    heroTitle: string;
    heroSubtitle: string;
    sectionTitle: string;
    versionBadge: string;
    privacySummary: string;
    privacyCardTitle: string;
    privacyCardStats: (count: number, sizeLabel: string) => string;
    sections: {
      playbackGestures: string;
      dataStorage: string;
      appearanceLocalization: string;
      systemApp: string;
    };
    rows: {
      resumeBehavior: string;
      longPressSpeed: string;
      doubleTapSkip: string;
      leftScreenDrag: string;
      headsetLockscreen: string;
      folderFilter: string;
      autoResume: string;
      rescanStorage: string;
      rescanStorageSub: string;
      allFilesPermission: string;
      recycleBin: string;
      recycleBinSub: string;
      jsonBackup: string;
      jsonBackupSub: string;
      themeLabel: string;
      languageLabel: string;
      deviceAppsUpdates: string;
      checkUpdateNow: string;
      checkUpdateAction: string;
      shareAppQr: string;
      aboutApp: string;
    };
    values: {
      resumeRemember: string;
      resumeRememberSub: string;
      resumeFromStart: string;
      resumeFromStartSub: string;
      headsetPauseAndLock: string;
      headsetPauseAndLockShort: string;
      lockscreenOnly: string;
      folderFilterAllVisible: string;
      folderFilterHiddenCount: (n: number) => string;
      brightnessDefault: string;
      lowerVolume: string;
      enabled: string;
      disabled: string;
      secondsShort: (n: number) => string;
      rescanning: string;
      rescanned: (n: number) => string;
      updatingSw: string;
      updatedSw: string;
      recycleBinEmpty: string;
      recycleBinSummary: (count: number, sizeStr: string) => string;
      allFilesEnabled: string;
      allFilesDisabled: string;
    };
    folderFilterModal: {
      title: string;
      subtitle: string;
      showNomediaLabel: string;
      showNomediaSub: string;
      foldersHeading: string;
      noFolders: string;
      nomediaTag: string;
      done: string;
    };
    themes: {
      oled: { title: string; short: string; desc: string };
      dark: { title: string; short: string; desc: string };
      light: { title: string; short: string; desc: string };
    };
    languages: {
      ar: string;
      arShort: string;
      en: string;
      enShort: string;
    };
    backupModal: {
      title: string;
      subtitle: string;
      exportBtn: string;
      importBtn: string;
      exportSuccess: string;
      importSuccess: string;
      importError: string;
    };
    qrModal: {
      title: string;
      subtitle: string;
      copyUrl: string;
      copiedUrl: string;
      scanHint: string;
    };
    aboutModal: {
      title: string;
      subtitle: string;
      versionRow: string;
      developerRow: string;
      engineRow: string;
      formatsTipTitle: string;
      formatsTipDesc: string;
      streamTipTitle: string;
      streamTipDesc: string;
    };
    downloadCenter: {
      title: string;
      subtitle: string;
      currentDeviceLabel: string;
      platforms: {
        Android: string;
        Desktop: string;
        iOS: string;
      };
      downloadApkBtn: string;
      installPwaBtn: string;
      installedPwaLabel: string;
      checkUpdatesBtn: string;
      checkingUpdates: string;
      upToDateMessage: string;
      nativeBadge: string;
      nativePackageLabel: string;
      nativeEngineLabel: string;
      nativeEngineValue: string;
      nativeUpToDateMessage: string;
      nativeUpdateAvailableTitle: (tag: string) => string;
      nativeUpdateCta: string;
      installUpdateNowBtn: (version: string) => string;
      updateBadgeLabel: (version: string) => string;
      downloadingApk: (pct: number) => string;
      installPermissionPrompt: string;
      installerLaunchedMsg: string;
      nativeOfflineError: string;
      quickLinksTitle: string;
      officialWebLink: string;
      mirvaPortalLink: string;
      iosHintTitle: string;
      iosHintBody: string;
      desktopHintBody: string;
      whatsNewTitle: string;
      whatsNewItems: string[];
    };
    footerVersionTitle: string;
    footerDescription: string;
    footerMirvaSignature: string;
  };
  trash: {
    title: string;
    retentionNote: string;
    emptyStateTitle: string;
    emptyStateDesc: string;
    restoreBtn: string;
    deletePermanentlyBtn: string;
    emptyTrashNowBtn: string;
    emptyTrashConfirmPrompt: string;
    movedLastVideoToast: string;
    movedToTrashToast: (count: number) => string;
    restoredToast: string;
    permanentlyDeletedToast: string;
    emptiedTrashToast: string;
    allFilesDialog: {
      title: string;
      body: string;
      openSettingsBtn: string;
      cancelBtn: string;
      enabledToast: string;
      stillDisabledToast: string;
    };
  };
}

const AR: Translations = {
  appBrand: 'مَدى • MADA',
  mirvaEcosystem: 'منظومة ميرفا • MIRVA',
  mirvaName: 'ميرفا — MIRVA',
  tabs: {
    video: 'الفيديو',
    music: 'الموسيقى',
    settings: 'الإعدادات',
  },
  headerActions: {
    webStream: 'رابط موقع',
    sort: 'فرز',
    scanImport: 'فحص الملفات',
    installCenter: 'مركز التحميل والتثبيت',
    backToFolders: 'العودة للمجلدات',
    search: 'بحث',
  },
  video: {
    foldersTitle: 'مجلدات الفيديو',
    pinnedSection: 'المجلدات المثبّتة',
    allFolders: 'كافة المجلدات',
    videosCount: (n) => (n === 1 ? 'فيديو واحد' : n === 2 ? 'فيديوهان' : `${n} فيديوهات`),
    emptyTitle: 'لا توجد ملفات فيديو بعد',
    emptySubtitle: 'استورد ملفات أو مجلدات من جهازك أو شغّل رابط بث مباشر للبدء.',
    importDirectBtn: '+ استيراد ملفات / مجلد',
    streamDirectBtn: 'تشغيل من رابط',
    openFolder: 'فتح المجلد',
    folderOptions: 'خيارات المجلد',
    pinFolderTitle: 'تثبيت مجلد بلون مميز',
    pinFolderSubtitle: 'اختر لون التمييز لتثبيت هذا المجلد في أعلى القائمة',
    unpinFolder: 'إلغاء تثبيت المجلد',
    pinnedBadge: 'مثبّت',
    choosePinColor: 'لون التثبيت',
    playVideo: 'تشغيل الفيديو',
    resumeLabel: 'استئناف',
    dismissResume: 'إخفاء شريط الاستئناف',
    noVideosInFolder: 'لا توجد مقاطع فيديو صالحة في هذا المجلد.',
    sampleBadge: 'تجريبي',
    streamBadge: 'بث مباشر',
    newBadge: 'جديد',
    lastWatchedBadge: 'آخر مشاهدة',
  },
  playlists: {
    chipLabel: 'قوائم التشغيل',
    addToPlaylist: 'إضافة إلى قائمة تشغيل',
    addModalTitle: 'إضافة إلى قائمة تشغيل',
    addModalSubtitle: (n) => `أضف ${n} مقطع فيديو إلى قائمة محفوظة أو أنشئ قائمة جديدة`,
    existingPlaylists: 'القوائم المحفوظة',
    newPlaylistLabel: 'أو أنشئ قائمة تشغيل جديدة',
    newPlaylistPlaceholder: 'اسم قائمة التشغيل...',
    createAndAdd: 'إنشاء وإضافة',
    createEmptyBtn: '+ قائمة تشغيل جديدة',
    managerTitle: 'قوائم تشغيل الفيديو',
    managerSubtitle: 'شغّل المقاطع بالتتابع أو أعد ترتيبها وإدارتها بحرية',
    emptyPlaylists: 'لا توجد قوائم تشغيل فيديو بعد — اضغط مطوّلاً على أي فيديو لإضافته.',
    playSequential: 'تشغيل الكل',
    renamePlaylist: 'إعادة تسمية القائمة',
    deletePlaylist: 'حذف القائمة',
    deletePlaylistConfirm: 'هل تريد حذف قائمة التشغيل هذه؟ ستبقى ملفات الفيديو الأصلية محفوظة.',
    moveUp: 'تحريك للأعلى',
    moveDown: 'تحريك للأسفل',
    removeFromPlaylist: 'إزالة من القائمة',
    addedToast: (name) => `تمت الإضافة إلى «${name}»`,
    itemsCount: (n) => (n === 1 ? 'فيديو واحد' : n === 2 ? 'فيديوهان' : `${n} فيديوهات`),
    nextInPlaylist: 'التالي في القائمة',
    prevInPlaylist: 'السابق في القائمة',
  },
  fileManager: {
    selectedCount: (n) => `تم تحديد ${n}`,
    selectAll: 'تحديد الكل',
    cancel: 'إلغاء',
    rename: 'إعادة التسمية',
    moveToFolder: 'نقل إلى مجلد',
    copy: 'نسخ',
    pasteHere: (n) => `لصق هنا (${n})`,
    clearClipboard: 'إلغاء النسخ',
    pinHighlight: 'تثبيت بلون مميز',
    deleteAction: 'حذف',
    details: 'خصائص / معلومات',
    renameFolderTitle: 'إعادة تسمية المجلد',
    renameVideoTitle: 'إعادة تسمية الفيديو',
    renameAudioTitle: 'إعادة تسمية المقطع الصوتي',
    renamePlaceholder: 'أدخل الاسم الجديد...',
    saveBtn: 'حفظ',
    moveTitle: 'نقل إلى مجلد',
    moveSubtitle: (n) => `اختر المجلد الوجهة لنقل ${n} عنصر أو أنشئ مجلداً جديداً`,
    existingFolders: 'المجلدات الموجودة',
    newFolderLabel: 'أو أنشئ مجلداً جديداً',
    newFolderPlaceholder: 'اسم المجلد الجديد...',
    createAndMove: 'إنشاء ونقل',
    deleteConfirmTitle: 'تأكيد الحذف',
    deleteConfirmBody: (n, isFolders, isAudio) =>
      isAudio
        ? isFolders
          ? `هل تريد إزالة ${n} مجلد صوتي من المكتبة؟`
          : `هل تريد حذف ${n} مقطع صوتي من المكتبة؟`
        : isFolders
          ? `هل تريد نقل فيديوهات ${n} مجلد إلى سلة المهملات (تُحفظ لمدة 24 ساعة)؟`
          : `هل تريد نقل ${n} مقطع فيديو إلى سلة المهملات (يُحفظ لمدة 24 ساعة)؟`,
    confirmDeleteBtn: 'حذف',
    detailsTitle: 'خصائص ومعلومات',
    detailName: 'الاسم',
    detailPath: 'المسار الكامل',
    detailType: 'النوع / الترميز',
    detailDuration: 'المدة الكلية',
    detailSize: 'الحجم',
    detailDate: 'تاريخ الإضافة',
    detailItemsCount: 'عدد العناصر',
    copySuffix: 'نسخة',
    copiedToast: (n) => `تم نسخ ${n} عنصر — اضغط "لصق هنا" في الوجهة المطلوبة`,
  },
  sortModal: {
    title: 'فرز المجلدات والمقاطع',
    fieldLabel: 'معيار الفرز',
    directionLabel: 'اتجاه الفرز',
    fields: {
      name: 'الاسم',
      size: 'الحجم',
      duration: 'الطول',
      date: 'التاريخ',
    },
    asc: 'تصاعدي ↑',
    desc: 'تنازلي ↓',
    apply: 'تم',
  },
  streamModal: {
    title: 'تشغيل رابط موقع أو بث مباشر',
    subtitle: 'أدخل رابط فيديو مباشر (MP4 / WebM / HLS) لتشغيله فوراً داخل مَدى',
    urlLabel: 'رابط البث أو الموقع',
    urlPlaceholder: 'https://example.com/video.mp4',
    titleLabel: 'عنوان اختياري',
    titlePlaceholder: 'بث مباشر — مَدى',
    playNow: 'تشغيل الآن',
    cancel: 'إلغاء',
    errors: {
      empty: 'يرجى إدخال رابط الفيديو أولاً.',
      invalid_protocol: 'يُسمح فقط بروابط http أو https.',
      malformed: 'صيغة الرابط غير صالحة، تأكد من كتابة النطاق بشكل صحيح.',
    },
  },
  importModal: {
    title: 'فحص واستيراد الوسائط',
    subtitleNative: 'يفحص مَدى جميع ملفات الفيديو والصوت من 0.1 ثانية وحتى عدة ساعات عبر MediaStore.',
    subtitleWeb: 'في وضع المتصفح يمكنك استيراد ملفات أو مجلدات محلية، مع فحص كل ملف من 0.1 ثانية فما فوق.',
    rescanDevice: 'إعادة فحص الجهاز الآن',
    pickFiles: 'استيراد ملفات فيديو أو صوت',
    pickFolder: 'استيراد مجلد كامل',
    restoreSamples: 'تضمين المقاطع التجريبية',
    scanning: 'جارٍ فحص الوسائط...',
    scanSuccess: (count) => `تم التعرف على ${count} ملف وسائط بنجاح.`,
    folderNotSupported: 'متصفحك يستخدم منتقي المجلدات القياسي، يتم فتحه الآن...',
    close: 'إغلاق',
  },
  player: {
    close: 'إغلاق المشغل',
    minimizeToAudio: 'التشغيل كصوت في الخلفية',
    speed: 'السرعة',
    subtitlesOn: 'الترجمة مفعّلة',
    subtitlesOff: 'الترجمة متوقفة',
    subtitleSampleLine: 'مَدى • MADA — معاينة مسار الترجمة المتزامن',
    play: 'تشغيل',
    pause: 'إيقاف مؤقت',
    seekBack: 'تراجع',
    seekForward: 'تقديم',
    streamError: 'تعذر تحميل هذا الرابط أو التنسيق في المتصفح الحالي.',
    lockScreen: 'قفل الشاشة',
    unlockScreen: 'إلغاء القفل',
    screenLockedHint: 'الشاشة مقفلة — اضغط لإظهار زر القفل',
    rotateScreen: 'تدوير الشاشة',
    portraitMode: 'عمودي',
    landscapeMode: 'أفقي',
    aspectFit: 'ملاءمة Fit',
    aspectFill: 'ملء الشاشة Fill',
    aspectStretch: 'تمدد Stretch',
    aspectCrop: 'اقتصاص Crop',
    resetZoom: 'إعادة توسيط 100%',
    volumeLabel: 'الصوت',
    brightnessLabel: 'السطوع',
    boostActive: 'تسريع',
    subtitleSettings: 'الترجمة',
    loadSubtitleFile: 'تحميل ملف (.srt / .vtt)',
    subtitleFontSize: 'حجم الخط',
    subtitleOffset: 'تزامن الترجمة (ثانية)',
    subtitleLoaded: (count) => `تم تحميل ${count} سطر ترجمة`,
    subtitleClear: 'إزالة الترجمة',
    gestureSettingsBtn: 'إيماءات المشغل',
    bgAndPipBtn: 'الخلفية ونافذة مصغّرة',
    pipStart: 'صورة داخل صورة (PiP)',
    pipExit: 'إنهاء صورة داخل صورة',
    pipUnsupported: 'نافذة PiP غير مدعومة لهذا البث في المتصفح الحالي.',
    audioBoostBtn: 'الصوت والتضخيم',
    audioBoostTitle: 'تضخيم الصوت البرمجي (حتى 200%)',
    audioDelayLabel: 'تأخير الصوت (تزامن بلوتوث)',
    audioDelayHint: 'اضبط تأخير الصوت ±0.1 ثانية لمطابقة الصورة أو سماعات البلوتوث',
    speedTitle: 'سرعة التشغيل',
    longPressBoostHint: (speed) => `الضغطة المطوّلة تسرّع التشغيل مؤقتاً إلى ${speed}x`,
    subtitleBackdropLabel: 'خلفية التباين للترجمة',
    resetOffset: 'تصفير 0.0s',
    headsetPausedToast: 'تم إيقاف التشغيل مؤقتاً لفصل السماعة',
    prevSmart: 'السابق (إعادة/السابق)',
    nextItem: 'التالي',
    moreBtn: 'المزيد والخصائص',
    moreTitle: 'خيارات إضافية',
    playbackInfo: 'معلومات التشغيل والملف',
    sleepTimer: 'مؤقت النوم',
    sleepTimerOff: 'إيقاف',
    sleepTimerMins: (mins) => `${mins} د`,
    sleepTimerEnded: 'انتهى مؤقت النوم — تم إيقاف التشغيل مؤقتاً',
    quickRowToggle: 'إظهار/إخفاء الشريط السريع',
    eqBtn: 'موازن الصوت (EQ)',
    openStreamQuick: 'فتح رابط بث مباشر',
    resolutionLabel: 'الدقة',
    formatLabel: 'التنسيق',
    drawerTitle: 'قائمة الخيارات',
    drawerDeleteNext: 'حذف والتالي',
    deleteNextConfirmPrompt: 'هل أنت متأكد من نقل هذا الفيديو إلى سلة المهملات والانتقال للتالي؟',
    confirmYes: 'نعم',
    confirmNo: 'لا',
    drawerPlaylists: 'قوائم التشغيل',
    drawerSpeedFF: 'سرعة الضغطة',
    drawerAspect: 'أبعاد العرض',
    drawerWebStream: 'تشغيل عبر الإنترنت',
    drawerBookmark: 'علامة مرجعية',
    drawerSleep: 'مؤقت النوم',
    drawerInfo: 'معلومات',
    drawerMore: 'المزيد',
    drawerShare: 'مشاركة',
    drawerEq: 'الميكسر',
    drawerRotate: 'تدوير',
    drawerReset: 'تصفير',
    shortcutsBarLabel: 'شريط الاختصارات',
    keepScreenOnLabel: 'إبقاء الشاشة مضاءة',
    sleepEndOfVideo: 'نهاية الفيديو',
    bookmarkTitle: 'العلامات المرجعية',
    bookmarkPlaceholder: 'اسم العلامة (اختياري)',
    addBookmarkBtn: 'حفظ الموضع الحالي',
    noBookmarks: 'لا توجد علامات مرجعية لهذا الفيديو بعد.',
    savedBookmarkToast: 'تم حفظ العلامة المرجعية',
    resetDoneToast: 'تم تصفير السرعة والأبعاد والتزامن',
    shareCopiedToast: 'تم نسخ بيانات الفيديو للمشاركة',
    folderPathLabel: 'المسار',
    sizeLabel: 'الحجم',
    activeTrackLabel: 'تفاصيل التشغيل',
    backToDrawer: 'رجوع',
  },
  music: {
    title: 'مكتبة الموسيقى واستوديو الصوت',
    subtitle: 'المقاطع الصوتية من 0.1 ثانية إلى ساعات — مع موازن 5 نطاقات وقصّ بدقة 0.1 ثانية',
    tracksCount: (n) => (n === 1 ? 'مقطع صوتي واحد' : `${n} مقطع صوتي`),
    playAll: 'تشغيل',
    shuffleAll: 'تبديل عشوائي',
    emptyTitle: 'لا توجد ملفات صوتية بعد',
    emptySubtitle: 'استورد ملفات صوتية من زر فحص الملفات لتشغيلها ومعالجتها.',
    playInMini: 'تشغيل في المشغل المصغر',
    nowPlaying: 'قيد التشغيل',
    subTabs: {
      all: 'الأغاني',
      folders: 'المجلدات',
      artists: 'الفنانون',
      playlists: 'قوائم التشغيل',
      favorites: 'المفضلة',
    },
    favoriteAdd: 'إضافة للمفضلة',
    favoriteRemove: 'إزالة من المفضلة',
    openStudio: 'استوديو الصوت',
    emptyFavorites: 'لم تُضف أي مقاطع إلى المفضلة بعد.',
    emptyPlaylists: 'لا توجد قوائم تشغيل صوتية بعد — اضغط مطوّلاً على أي مقطع لإضافته.',
    trackOptions: 'خيارات المقطع',
    trimAction: 'قصّ الصوت 0.1s',
    queueTitle: 'قائمة الانتظار',
    emptyQueue: 'لا توجد مقاطع في قائمة الانتظار.',
    sleepEndOfTrack: 'نهاية المقطع',
    seekBack10: 'تراجع 10 ثوانٍ',
    seekForward10: 'تقديم 10 ثوانٍ',
    shuffleToggle: 'تبديل عشوائي',
    repeatOff: 'تكرار متوقف',
    repeatAll: 'تكرار القائمة',
    repeatOne: 'تكرار المقطع',
    nowPlayingModes: {
      song: 'أغنية',
      lyrics: 'كلمات الأغاني',
    },
    studioSheets: {
      eq: 'الموازن',
      speedLoop: 'السرعة والتكرار',
      trimmer: 'قصّ الصوت',
    },
    studio: {
      title: 'استوديو الصوت • MADA DSP',
      tabs: {
        player: 'التشغيل',
        mixer: 'الموازن DSP',
        lyrics: 'الكلمات',
        trimmer: 'قصّ الصوتيات',
      },
      speedLabel: 'سرعة التشغيل (حفظ النغمة)',
      abLoop: 'حلقة التكرار A-B',
      setA: 'تحديد نقطة A',
      setB: 'تحديد نقطة B',
      clearAB: 'إلغاء A-B',
      eqTitle: 'موازن بياني 5 نطاقات',
      presets: {
        normal: 'عادي',
        deep_bass: 'باس عميق',
        lecture_clarity: 'وضوح صوت المحاضرات',
        surround: 'محيطي',
        custom: 'مخصّص',
      },
      bassBoost: 'تعزيز الباس (Bass Boost)',
      stereoBalance: 'توازن الستيريو (L / R)',
      panLeft: 'يسار L',
      panCenter: 'وسط',
      panRight: 'يمين R',
      preamp: 'تضخيم مبدئي (Preamp)',
      resetDsp: 'إعادة ضبط الصوت',
      lyricsTitle: 'كلمات ونصوص متزامنة (.lrc / .srt / .vtt)',
      loadLyricsFile: 'إرفاق ملف كلمات أو ترجمة',
      lyricsHint: 'اضغط على أي سطر للانتقال الفوري إلى توقيته',
      noLyrics: 'لا توجد كلمات مرفقة لهذا المقطع — يمكنك تحميل ملف .lrc أو .srt.',
      trimmerTitle: 'قصّ الصوتيات بدقة 0.1 ثانية',
      trimStart: 'بداية القص',
      trimEnd: 'نهاية القص',
      trimDuration: 'مدة المقطع',
      previewSelection: 'معاينة التحديد',
      exportWav: 'تصدير وحفظ WAV',
      exporting: 'جارٍ التصدير...',
      exportReady: 'تم تصدير المقطع الصوتي بنجاح.',
    },
  },
  miniPlayer: {
    backgroundVideo: 'فيديو بالخلفية',
    audioTrack: 'مسار صوتي',
    expand: 'توسيع المشغل',
    close: 'إيقاف وإغلاق',
  },
  settings: {
    quickThemeToggle: 'تبديل المظهر سريعاً',
    backToSettings: 'العودة إلى الإعدادات',
    backExitToast: 'اسحب مرة أخرى للخروج',
    categories: {
      playback: 'التشغيل والإيماءات',
      recycleBin: 'سلة المهملات',
      appearance: 'المظهر والتخصيص',
      data: 'البيانات والتخزين',
      dataSub: 'إعادة فحص الذاكرة والنسخ الاحتياطي JSON',
      about: 'حول التطبيق والتحديثات',
      aboutSub: 'v2.5.0 • تحديثات GitHub ومشاركة QR',
      appVersionLabel: 'إصدار التطبيق',
      privacyBadge: '100% محلي بدون حساب',
    },
    heroTitle: 'مَدى — MADA',
    heroSubtitle: 'الإصدار v2.5.0 • منظومة MIRVA',
    sectionTitle: 'الإعدادات',
    versionBadge: 'v2.5.0',
    privacySummary:
      'تعمل جميع أدوات التشغيل والميكسر والمعالجة داخل جهازك بدون إنترنت. لا تُرفع ملفاتك إلى أي خادم خارجي.',
    privacyCardTitle: 'خصوصية محلية 100% — بدون حساب',
    privacyCardStats: (count, sizeLabel) =>
      `${count} ملف وسائط محلي • ${sizeLabel} على جهازك`,
    sections: {
      playbackGestures: 'التشغيل والإيماءات',
      dataStorage: 'البيانات والتخزين',
      appearanceLocalization: 'المظهر والتخصيص',
      systemApp: 'النظام والتطبيق',
    },
    rows: {
      resumeBehavior: 'سلوك الاستئناف',
      longPressSpeed: 'سرعة الضغطة المطوّلة',
      doubleTapSkip: 'مدة القفز بالنقر المزدوج',
      leftScreenDrag: 'سحب الشاشة الأيسر',
      headsetLockscreen: 'سلوك السماعات والخلفية',
      folderFilter: 'تصفية المجلدات',
      autoResume: 'سلوك الاستئناف',
      rescanStorage: 'إعادة فحص ذاكرة الجهاز',
      rescanStorageSub: 'فحص شامل للملفات من 0.1 ثانية إلى عدة ساعات',
      allFilesPermission: 'صلاحية إدارة الملفات الكاملة',
      recycleBin: 'سلة المهملات',
      recycleBinSub: 'تحفظ الفيديوهات المحذوفة لمدة 24 ساعة ثم تُحذف نهائياً',
      jsonBackup: 'النسخ الاحتياطي للإعدادات والمفضلة (JSON)',
      jsonBackupSub: 'تصدير أو استيراد المجلدات المثبّتة، إعدادات EQ، ومواقع التوقف',
      themeLabel: 'المظهر (Theme)',
      languageLabel: 'لغة الواجهة (Language)',
      deviceAppsUpdates: 'تطبيقات الجهاز والتحديثات',
      checkUpdateNow: 'فحص وتحديث التطبيق الآن',
      checkUpdateAction: 'تحديث فوري',
      shareAppQr: 'مشاركة التطبيق (QR)',
      aboutApp: 'حول التطبيق',
    },
    values: {
      resumeRemember: 'تذكّر الموضع والإعدادات',
      resumeRememberSub: 'حفظ وقت التوقف وسرعة التشغيل ومزامنة الترجمة لكل ملف',
      resumeFromStart: 'من البداية دائماً',
      resumeFromStartSub: 'تشغيل كل ملف من الثانية 00:00 دون استئناف تلقائي',
      headsetPauseAndLock: 'إيقاف تلقائي عند فصل السماعة + أزرار القفل',
      headsetPauseAndLockShort: 'فصل السماعة + القفل',
      lockscreenOnly: 'أزرار القفل فقط',
      folderFilterAllVisible: 'الكل ظاهر',
      folderFilterHiddenCount: (n) => `${n} مجلد مخفي`,
      brightnessDefault: 'السطوع (افتراضي)',
      lowerVolume: 'خفض مستوى الصوت',
      enabled: 'مفعّل',
      disabled: 'إيقاف',
      secondsShort: (n) => (n === 5 ? '5 ثوانٍ' : n === 10 ? '10 ثوانٍ' : `${n} ثانية`),
      rescanning: 'جارٍ الفحص...',
      rescanned: (n) => `تم تحديث ${n} ملف`,
      updatingSw: 'جارٍ التحديث...',
      updatedSw: 'تم التحديث إلى أحدث نسخة',
      recycleBinEmpty: 'فارغة',
      recycleBinSummary: (count, sizeStr) =>
        `${count === 1 ? 'فيديو واحد' : count === 2 ? '2 فيديوهات' : count <= 10 ? `${count} فيديوهات` : `${count} فيديو`} • ${sizeStr}`,
      allFilesEnabled: 'مفعّلة • حذف صامت مباشر',
      allFilesDisabled: 'غير مفعّلة • اضغط للتفعيل',
    },
    folderFilterModal: {
      title: 'تصفية المجلدات وملفات (.nomedia)',
      subtitle: 'حدد المجلدات التي تريد إظهارها أو إخفاءها من المكتبة دون حذف ملفاتها',
      showNomediaLabel: 'إظهار المجلدات المخفية و (.nomedia)',
      showNomediaSub: 'عرض المجلدات التي تبدأ بنقطة أو تحتوي على ملف .nomedia',
      foldersHeading: 'المجلدات المكتشفة',
      noFolders: 'لا توجد مجلدات مفحوصة حالياً.',
      nomediaTag: '.nomedia / مخفي',
      done: 'تم',
    },
    themes: {
      oled: { title: 'داكن OLED', short: 'داكن OLED', desc: 'أسود نقي #000000 لشاشات AMOLED' },
      dark: { title: 'داكن Dark', short: 'داكن', desc: 'رمادي ليلي عميق #09090B' },
      light: { title: 'فاتح Light', short: 'فاتح', desc: 'نهاري مشرق #F8FAFC' },
    },
    languages: {
      ar: 'العربية (RTL)',
      arShort: 'العربية',
      en: 'English (LTR)',
      enShort: 'English',
    },
    backupModal: {
      title: 'النسخ الاحتياطي والاستعادة (JSON)',
      subtitle: 'حفظ واسترجاع المجلدات المثبّتة، إعدادات الموازن EQ، المفضلة، ومواقع الاستئناف محلياً',
      exportBtn: 'تصدير نسخة احتياطية (JSON)',
      importBtn: 'استيراد من ملف JSON',
      exportSuccess: 'تم تنزيل ملف النسخة الاحتياطية بنجاح.',
      importSuccess: 'تمت استعادة الإعدادات والمفضلة والمجلدات المثبّتة بنجاح.',
      importError: 'تعذر قراءة الملف — تأكد من اختيار ملف نسخ احتياطي صالح من مَدى.',
    },
    qrModal: {
      title: 'مشاركة التطبيق عبر QR',
      subtitle: 'امسح الرمز لفتح مَدى — MADA على الويب أو تحميل التطبيق على هاتف آخر',
      copyUrl: 'نسخ رابط التطبيق',
      copiedUrl: 'تم نسخ الرابط!',
      scanHint: 'يعمل عبر المتصفح أو كتطبيق أندرويد محلي بدون حساب أو تسجيل',
    },
    aboutModal: {
      title: 'حول مَدى — MADA',
      subtitle: 'مشغّل وسائط واستوديو صوتي ضمن منظومة MIRVA / ميرفا',
      versionRow: 'الإصدار الحالي: v2.5.0 (250)',
      developerRow: 'التطوير: منظومة MIRVA • ميرفا',
      engineRow: 'المعالجة: محرك Web Audio DSP + جسر MediaStore المحلي',
      formatsTipTitle: 'التنسيقات والملفات المدعومة',
      formatsTipDesc: 'فيديو (MP4, WebM, MKV, HLS M3U8, روابط ويب)، صوت (WAV, MP3, OGG, FLAC)، ترجمة وكلمات (.srt, .vtt, .lrc).',
      streamTipTitle: 'نصائح البث الشبكي والتشغيل',
      streamTipDesc: 'استخدم زر "رابط موقع" لتشغيل روابط البث المباشر أو روابط الفيديو المدمجة، ومع الضغط المطوّل للتسريع السريع حتى 3.0x.',
    },
    downloadCenter: {
      title: 'مركز التحميل والتثبيت الذكي',
      subtitle: 'تحديثات وتثبيت مَدى MADA لنظام جهازك',
      currentDeviceLabel: 'جهازك الحالي',
      platforms: {
        Android: 'Android',
        Desktop: 'Desktop',
        iOS: 'iOS',
      },
      downloadApkBtn: 'تحميل التحديث لأندرويد (APK)',
      installPwaBtn: 'تثبيت فوري كتطبيق ويب (PWA)',
      installedPwaLabel: 'التطبيق مثبّت ويعمل بالوضع المستقل',
      checkUpdatesBtn: 'فحص التحديثات الآن',
      checkingUpdates: 'جارٍ فحص التحديثات...',
      upToDateMessage: 'أنت تستخدم أحدث إصدار متاح (v2.5.0).',
      nativeBadge: 'تطبيق أندرويد أصلي • v2.5.0',
      nativePackageLabel: 'معرّف الحزمة',
      nativeEngineLabel: 'محرك التشغيل النشط',
      nativeEngineValue: 'Media3 Audio + Direct Storage',
      nativeUpToDateMessage: 'أنت تستخدم أحدث إصدار رسمي v2.5.0',
      nativeUpdateAvailableTitle: (tag: string) => `يتوفر إصدار جديد (${tag})`,
      nativeUpdateCta: 'تحديث إلى الإصدار الجديد (APK)',
      installUpdateNowBtn: (version: string) => `تحديث التطبيق الآن (v${version})`,
      updateBadgeLabel: (version: string) => `تحديث v${version}`,
      downloadingApk: (pct: number) => `جارٍ تحميل التحديث... ${pct}%`,
      installPermissionPrompt: 'يرجى تفعيل «السماح من هذا المصدر» ثم اضغط تحديث التطبيق الآن مجدداً.',
      installerLaunchedMsg: 'تم فتح مثبّت أندرويد لإكمال التحديث.',
      nativeOfflineError: 'تعذر الاتصال بالخادم — تحقق من اتصال الإنترنت وحاول مجدداً.',
      quickLinksTitle: 'روابط مَدى ومنظومة ميرفا',
      officialWebLink: 'فتح موقع مَدى الرسمي (Web)',
      mirvaPortalLink: 'بوابة منظومة ميرفا • MIRVA',
      iosHintTitle: 'طريقة التثبيت على Safari / iOS',
      iosHintBody: 'اضغط على زر المشاركة في Safari ثم اختر "إضافة إلى الشاشة الرئيسية".',
      desktopHintBody: 'اضغط على أيقونة التثبيت في شريط عنوان المتصفح لإضافة مَدى كتطبيق مستقل.',
      whatsNewTitle: 'ما الجديد في هذا الإصدار',
      whatsNewItems: [
        'اكتشاف تلقائي شامل للوسائط من 0.1 ثانية وحتى عدة ساعات عبر MediaStore والملفات المحلية.',
        'إيماءات تشغيل متقدمة على نمط MX مع سرعة ضغط مطوّل مخصّصة (1.5x–3.0x) وزوم باللمس المزدوج.',
        'استوديو صوتي بموازن 5 نطاقات + تزامن .lrc / .srt + قصّ صوتيات WAV بدقة 0.1 ثانية.',
        'تثبيت مجلدات الفيديو بألوان مميزة مع التشغيل الصوتي في الخلفية.',
        'خصوصية محلية 100% — لا سحابة ولا حسابات ولا أي تتبع.',
      ],
    },
    footerVersionTitle: 'v2.5.0 مَدى • MADA',
    footerDescription:
      'من تطوير MIRVA (ميرفا) — مشغّل وسائط واستوديو صوتي محلي بالكامل بدون سحابة أو تتبع.',
    footerMirvaSignature: 'MIRVA • ميرفا',
  },
  trash: {
    title: 'سلة المهملات',
    retentionNote: 'تحفظ الفيديوهات المحذوفة لمدة 24 ساعة ثم تُحذف نهائياً',
    emptyStateTitle: 'سلة المهملات فارغة',
    emptyStateDesc: 'الفيديوهات التي تنقلها إلى سلة المهملات تظهر هنا ويمكن استعادتها خلال 24 ساعة.',
    restoreBtn: 'استعادة',
    deletePermanentlyBtn: 'حذف نهائي',
    emptyTrashNowBtn: 'إفراغ السلة الآن',
    emptyTrashConfirmPrompt: 'هل أنت متأكد من حذف جميع الفيديوهات في سلة المهملات نهائياً؟ لا يمكن التراجع عن هذا الإجراء.',
    movedLastVideoToast: 'تم نقل آخر فيديو إلى سلة المهملات',
    movedToTrashToast: (count: number) =>
      count === 1
        ? 'تم نقل الفيديو إلى سلة المهملات (24 ساعة)'
        : `تم نقل ${count} فيديوهات إلى سلة المهملات (24 ساعة)`,
    restoredToast: 'تمت استعادة الفيديو إلى مجلده الأصلي',
    permanentlyDeletedToast: 'تم حذف الفيديو نهائياً',
    emptiedTrashToast: 'تم إفراغ سلة المهملات نهائياً',
    allFilesDialog: {
      title: 'تفعيل الحذف الصامت المباشر',
      body: 'فعّل صلاحية «السماح بالوصول لإدارة جميع الملفات» مرة واحدة فقط ليتمكن مَدى من نقل الفيديوهات مباشرةً إلى سلة المهملات (24 ساعة) وإزالتها من الجهاز فوراً بدون أي نوافذ تأكيد متكررة من أندرويد.',
      openSettingsBtn: 'فتح الإعدادات للتفعيل',
      cancelBtn: 'إلغاء',
      enabledToast: 'تم تفعيل الحذف الصامت المباشر بنجاح',
      stillDisabledToast: 'لم يتم تفعيل الصلاحية بعد — يمكنك تفعيلها من الإعدادات ← البيانات والتخزين',
    },
  },
};

const EN: Translations = {
  appBrand: 'مَدى • MADA',
  mirvaEcosystem: 'MIRVA Ecosystem • ميرفا',
  mirvaName: 'MIRVA — ميرفا',
  tabs: {
    video: 'Video',
    music: 'Music',
    settings: 'Settings',
  },
  headerActions: {
    webStream: 'Web Stream',
    sort: 'Sort',
    scanImport: 'Scan Media',
    installCenter: 'Download & Install Center',
    backToFolders: 'Back to Folders',
    search: 'Search',
  },
  video: {
    foldersTitle: 'Video Folders',
    pinnedSection: 'Pinned Folders',
    allFolders: 'All Folders',
    videosCount: (n) => (n === 1 ? '1 video' : `${n} videos`),
    emptyTitle: 'No video files yet',
    emptySubtitle: 'Import local videos or folders from your device, or play a direct stream URL.',
    importDirectBtn: '+ Import Files / Folder',
    streamDirectBtn: 'Play Stream URL',
    openFolder: 'Open folder',
    folderOptions: 'Folder options',
    pinFolderTitle: 'Pin Folder with Highlight Color',
    pinFolderSubtitle: 'Choose an accent highlight to pin this folder at the top',
    unpinFolder: 'Unpin Folder',
    pinnedBadge: 'Pinned',
    choosePinColor: 'Highlight color',
    playVideo: 'Play video',
    resumeLabel: 'Resume',
    dismissResume: 'Dismiss resume bar',
    noVideosInFolder: 'No valid videos found in this folder.',
    sampleBadge: 'Sample',
    streamBadge: 'Stream',
    newBadge: 'New',
    lastWatchedBadge: 'Last Watched',
  },
  playlists: {
    chipLabel: 'Playlists',
    addToPlaylist: 'Add to Playlist',
    addModalTitle: 'Add to Playlist',
    addModalSubtitle: (n) => `Add ${n} video(s) to an existing playlist or create a new one`,
    existingPlaylists: 'Saved Playlists',
    newPlaylistLabel: 'Or create a new playlist',
    newPlaylistPlaceholder: 'Playlist name...',
    createAndAdd: 'Create & Add',
    createEmptyBtn: '+ New Playlist',
    managerTitle: 'Video Playlists',
    managerSubtitle: 'Play videos sequentially or reorder and manage your playlists',
    emptyPlaylists: 'No video playlists yet — long-press any video to add it.',
    playSequential: 'Play All',
    renamePlaylist: 'Rename Playlist',
    deletePlaylist: 'Delete Playlist',
    deletePlaylistConfirm: 'Delete this playlist? Original video files will not be deleted.',
    moveUp: 'Move up',
    moveDown: 'Move down',
    removeFromPlaylist: 'Remove from playlist',
    addedToast: (name) => `Added to "${name}"`,
    itemsCount: (n) => (n === 1 ? '1 video' : `${n} videos`),
    nextInPlaylist: 'Next in playlist',
    prevInPlaylist: 'Previous in playlist',
  },
  fileManager: {
    selectedCount: (n) => `${n} selected`,
    selectAll: 'Select All',
    cancel: 'Cancel',
    rename: 'Rename',
    moveToFolder: 'Move to Folder',
    copy: 'Copy',
    pasteHere: (n) => `Paste here (${n})`,
    clearClipboard: 'Clear clipboard',
    pinHighlight: 'Pin Highlight',
    deleteAction: 'Delete',
    details: 'Details',
    renameFolderTitle: 'Rename Folder',
    renameVideoTitle: 'Rename Video',
    renameAudioTitle: 'Rename Audio Track',
    renamePlaceholder: 'Enter new name...',
    saveBtn: 'Save',
    moveTitle: 'Move to Folder',
    moveSubtitle: (n) => `Pick a destination folder for ${n} item(s) or create a new folder`,
    existingFolders: 'Existing Folders',
    newFolderLabel: 'Or create a new folder',
    newFolderPlaceholder: 'New folder name...',
    createAndMove: 'Create & Move',
    deleteConfirmTitle: 'Confirm Delete',
    deleteConfirmBody: (n, isFolders, isAudio) =>
      isAudio
        ? isFolders
          ? `Remove ${n} selected audio folder(s) from your library?`
          : `Remove ${n} selected audio track(s) from your library?`
        : isFolders
          ? `Move videos from ${n} selected folder(s) to the 24-hour Recycle Bin?`
          : `Move ${n} selected video(s) to the 24-hour Recycle Bin?`,
    confirmDeleteBtn: 'Delete',
    detailsTitle: 'Properties & Info',
    detailName: 'Name',
    detailPath: 'Full Path',
    detailType: 'Format / Codec',
    detailDuration: 'Total Duration',
    detailSize: 'Size',
    detailDate: 'Date Added',
    detailItemsCount: 'Items',
    copySuffix: 'Copy',
    copiedToast: (n) => `Copied ${n} item(s) — tap "Paste here" inside any destination`,
  },
  sortModal: {
    title: 'Sort Folders & Videos',
    fieldLabel: 'Sort by',
    directionLabel: 'Direction',
    fields: {
      name: 'Name',
      size: 'Size',
      duration: 'Duration',
      date: 'Date',
    },
    asc: 'Ascending ↑',
    desc: 'Descending ↓',
    apply: 'Done',
  },
  streamModal: {
    title: 'Open Web Stream URL',
    subtitle: 'Enter a direct media stream URL (MP4 / WebM / HLS) to play inside MADA',
    urlLabel: 'Stream URL',
    urlPlaceholder: 'https://example.com/video.mp4',
    titleLabel: 'Optional Title',
    titlePlaceholder: 'MADA Live Stream',
    playNow: 'Play Stream',
    cancel: 'Cancel',
    errors: {
      empty: 'Please enter a stream URL first.',
      invalid_protocol: 'Only http:// and https:// URLs are supported.',
      malformed: 'Invalid URL format. Please include a valid domain.',
    },
  },
  importModal: {
    title: 'Scan & Import Media',
    subtitleNative: 'MADA queries Android MediaStore for every video and audio file from 0.1s up to multi-hour files.',
    subtitleWeb: 'In browser mode, import local files or entire folders (0.1s+ duration supported) alongside sample reels.',
    rescanDevice: 'Rescan Device Media',
    pickFiles: 'Import Video or Audio Files',
    pickFolder: 'Import Local Folder',
    restoreSamples: 'Include Sample Media',
    scanning: 'Scanning media...',
    scanSuccess: (count) => `Discovered ${count} valid media items.`,
    folderNotSupported: 'Opening standard folder picker...',
    close: 'Close',
  },
  player: {
    close: 'Close player',
    minimizeToAudio: 'Play as Background Audio',
    speed: 'Speed',
    subtitlesOn: 'Subtitles On',
    subtitlesOff: 'Subtitles Off',
    subtitleSampleLine: 'MADA • مَدى — Synchronized subtitle preview',
    play: 'Play',
    pause: 'Pause',
    seekBack: 'Rewind',
    seekForward: 'Forward',
    streamError: 'Unable to load this stream URL or media format in the current browser.',
    lockScreen: 'Lock Screen',
    unlockScreen: 'Unlock Screen',
    screenLockedHint: 'Screen locked — tap to reveal unlock control',
    rotateScreen: 'Rotate Screen',
    portraitMode: 'Portrait',
    landscapeMode: 'Landscape',
    aspectFit: 'Fit',
    aspectFill: 'Fill',
    aspectStretch: 'Stretch',
    aspectCrop: 'Crop',
    resetZoom: 'Reset 100%',
    volumeLabel: 'Volume',
    brightnessLabel: 'Brightness',
    boostActive: 'Boost',
    subtitleSettings: 'Subtitles',
    loadSubtitleFile: 'Load Subtitle (.srt / .vtt)',
    subtitleFontSize: 'Font Size',
    subtitleOffset: 'Timing Offset (sec)',
    subtitleLoaded: (count) => `Loaded ${count} subtitle cues`,
    subtitleClear: 'Clear Subtitles',
    gestureSettingsBtn: 'Player Gestures',
    bgAndPipBtn: 'Background & PiP',
    pipStart: 'Picture-in-Picture (PiP)',
    pipExit: 'Exit Picture-in-Picture',
    pipUnsupported: 'Picture-in-Picture is not supported for this stream or browser.',
    audioBoostBtn: 'Audio Boost & Sync',
    audioBoostTitle: 'Software Volume Boost (up to 200%)',
    audioDelayLabel: 'Audio Sync Delay',
    audioDelayHint: 'Adjust audio delay in ±0.1s steps to fix Bluetooth lip-sync lag',
    speedTitle: 'Playback Speed',
    longPressBoostHint: (speed) => `Hold screen to temporarily boost to ${speed}x`,
    subtitleBackdropLabel: 'Subtitle Contrast Backdrop',
    resetOffset: 'Reset 0.0s',
    headsetPausedToast: 'Playback paused automatically — headset disconnected',
    prevSmart: 'Previous (Restart / Prev)',
    nextItem: 'Next',
    moreBtn: 'More & Info',
    moreTitle: 'More Options',
    playbackInfo: 'Playback Info',
    sleepTimer: 'Sleep Timer',
    sleepTimerOff: 'Off',
    sleepTimerMins: (mins) => `${mins}m`,
    sleepTimerEnded: 'Sleep timer finished — playback paused',
    quickRowToggle: 'Toggle quick actions',
    eqBtn: 'Equalizer (5-Band EQ)',
    openStreamQuick: 'Play Web Stream URL',
    resolutionLabel: 'Resolution',
    formatLabel: 'Format',
    drawerTitle: 'Player Menu',
    drawerDeleteNext: 'Delete & Next',
    deleteNextConfirmPrompt: 'Are you sure you want to move this video to the Recycle Bin and play the next one?',
    confirmYes: 'Yes',
    confirmNo: 'No',
    drawerPlaylists: 'Playlists',
    drawerSpeedFF: 'Speed FF',
    drawerAspect: 'Aspect Ratio',
    drawerWebStream: 'Web Stream',
    drawerBookmark: 'Bookmark',
    drawerSleep: 'Sleep Timer',
    drawerInfo: 'Info',
    drawerMore: 'More',
    drawerShare: 'Share',
    drawerEq: 'Equalizer',
    drawerRotate: 'Rotate',
    drawerReset: 'Reset',
    shortcutsBarLabel: 'Shortcuts Bar',
    keepScreenOnLabel: 'Keep Screen On',
    sleepEndOfVideo: 'End of Video',
    bookmarkTitle: 'Video Bookmarks',
    bookmarkPlaceholder: 'Bookmark label (optional)',
    addBookmarkBtn: 'Save Current Position',
    noBookmarks: 'No bookmarks saved for this video yet.',
    savedBookmarkToast: 'Bookmark saved',
    resetDoneToast: 'Speed, zoom & sync reset to defaults',
    shareCopiedToast: 'Video link copied for sharing',
    folderPathLabel: 'Folder Path',
    sizeLabel: 'File Size',
    activeTrackLabel: 'Active Track',
    backToDrawer: 'Back',
  },
  music: {
    title: 'Music Library & Audio DSP Studio',
    subtitle: 'Scanned tracks from 0.1s to hours — 5-band EQ, synced lyrics, A-B loop & 0.1s trimmer',
    tracksCount: (n) => (n === 1 ? '1 audio track' : `${n} audio tracks`),
    playAll: 'Play',
    shuffleAll: 'Shuffle',
    emptyTitle: 'No audio tracks yet',
    emptySubtitle: 'Import local audio files via Scan Media to play and master them.',
    playInMini: 'Play in Mini-Player',
    nowPlaying: 'Now Playing',
    subTabs: {
      all: 'Songs',
      folders: 'Folders',
      artists: 'Artists',
      playlists: 'Playlists',
      favorites: 'Favorites',
    },
    favoriteAdd: 'Add to Favorites',
    favoriteRemove: 'Remove from Favorites',
    openStudio: 'Audio Studio',
    emptyFavorites: 'No favorite tracks yet. Tap the heart icon on any track.',
    emptyPlaylists: 'No audio playlists yet — long-press any track to add it.',
    trackOptions: 'Track Options',
    trimAction: '0.1s Trim',
    queueTitle: 'Up Next Queue',
    emptyQueue: 'No tracks in the playback queue.',
    sleepEndOfTrack: 'End of Track',
    seekBack10: 'Rewind 10s',
    seekForward10: 'Forward 10s',
    shuffleToggle: 'Toggle Shuffle',
    repeatOff: 'Repeat Off',
    repeatAll: 'Repeat All',
    repeatOne: 'Repeat One',
    nowPlayingModes: {
      song: 'Song',
      lyrics: 'Lyrics',
    },
    studioSheets: {
      eq: 'Equalizer',
      speedLoop: 'Speed & Loop',
      trimmer: '0.1s Trim',
    },
    studio: {
      title: 'Audio Studio • MADA DSP',
      tabs: {
        player: 'Player',
        mixer: 'DSP Mixer',
        lyrics: 'Lyrics',
        trimmer: '0.1s Trimmer',
      },
      speedLabel: 'Playback Speed (Pitch Preserved)',
      abLoop: 'A-B Repeat Loop',
      setA: 'Set Point A',
      setB: 'Set Point B',
      clearAB: 'Clear A-B',
      eqTitle: '5-Band Graphic Equalizer',
      presets: {
        normal: 'Normal',
        deep_bass: 'Deep Bass',
        lecture_clarity: 'Lecture Clarity',
        surround: 'Surround',
        custom: 'Custom',
      },
      bassBoost: 'Bass Boost',
      stereoBalance: 'Stereo Balance (L / R)',
      panLeft: 'Left',
      panCenter: 'Center',
      panRight: 'Right',
      preamp: 'Preamp Gain',
      resetDsp: 'Reset DSP',
      lyricsTitle: 'Synced Lyrics & Subtitles (.lrc / .srt / .vtt)',
      loadLyricsFile: 'Attach .lrc / .srt / .vtt File',
      lyricsHint: 'Tap any line to jump playback directly to that timestamp',
      noLyrics: 'No synced lyrics attached yet. Load an .lrc, .srt, or .vtt file.',
      trimmerTitle: '0.1s Precision Audio Trimmer',
      trimStart: 'Trim Start',
      trimEnd: 'Trim End',
      trimDuration: 'Selection',
      previewSelection: 'Preview Clip',
      exportWav: 'Export & Download WAV',
      exporting: 'Exporting...',
      exportReady: 'Trimmed WAV clip exported cleanly.',
    },
  },
  miniPlayer: {
    backgroundVideo: 'Background Video',
    audioTrack: 'Audio Track',
    expand: 'Expand Player',
    close: 'Stop & Close',
  },
  settings: {
    quickThemeToggle: 'Quick Theme Toggle',
    backToSettings: 'Back to Settings',
    backExitToast: 'Swipe back again to exit',
    categories: {
      playback: 'Playback & Gestures',
      recycleBin: 'Recycle Bin',
      appearance: 'Appearance & Customization',
      data: 'Data & Backup',
      dataSub: 'Device storage rescan & JSON backup',
      about: 'About & Updates',
      aboutSub: 'v2.5.0 • GitHub updates & QR share',
      appVersionLabel: 'App Version',
      privacyBadge: '100% Local • No Account',
    },
    heroTitle: 'مَدى — MADA',
    heroSubtitle: 'Version v2.5.0 • MIRVA Ecosystem',
    sectionTitle: 'Settings',
    versionBadge: 'v2.5.0',
    privacySummary:
      'All playback, DSP mixing, and audio trimming run locally inside your device without internet. Your media files never leave your device.',
    privacyCardTitle: '100% Local Privacy — No Account Needed',
    privacyCardStats: (count, sizeLabel) =>
      `${count} local media files • ${sizeLabel} on your device`,
    sections: {
      playbackGestures: 'Playback & Gestures',
      dataStorage: 'Data & Storage',
      appearanceLocalization: 'Appearance & Localization',
      systemApp: 'System & App',
    },
    rows: {
      resumeBehavior: 'Resume & Memory',
      longPressSpeed: 'Long-Press Boost Speed',
      doubleTapSkip: 'Double-Tap Seek',
      leftScreenDrag: 'Left Vertical Drag',
      headsetLockscreen: 'Headset & Lockscreen Media',
      folderFilter: 'Folder Filter & .nomedia',
      autoResume: 'Resume & Memory',
      rescanStorage: 'Rescan Device Storage',
      rescanStorageSub: 'Scan all media files from 0.1s to multi-hour tracks',
      allFilesPermission: 'All-Files Access Permission',
      recycleBin: 'Recycle Bin',
      recycleBinSub: 'Deleted videos are kept for 24 hours before permanent removal',
      jsonBackup: 'Settings & Favorites Backup (JSON)',
      jsonBackupSub: 'Export or import pinned folders, EQ presets, and playback positions',
      themeLabel: 'Theme',
      languageLabel: 'Interface Language',
      deviceAppsUpdates: 'Device Apps & Updates',
      checkUpdateNow: 'Check & Update App Now',
      checkUpdateAction: 'Update Now',
      shareAppQr: 'Share App (QR)',
      aboutApp: 'About MADA',
    },
    values: {
      resumeRemember: 'Remember Position & Settings',
      resumeRememberSub: 'Saves exact timestamp, speed, and subtitle/audio offset per file',
      resumeFromStart: 'Always From Beginning',
      resumeFromStartSub: 'Start every video from 00:00 without auto-resume',
      headsetPauseAndLock: 'Auto-Pause on Headset Unplug + Lockscreen',
      headsetPauseAndLockShort: 'Unplug Pause + Lockscreen',
      lockscreenOnly: 'Lockscreen Controls Only',
      folderFilterAllVisible: 'All visible',
      folderFilterHiddenCount: (n) => `${n} hidden`,
      brightnessDefault: 'Brightness (Default)',
      lowerVolume: 'Lower Volume',
      enabled: 'Enabled',
      disabled: 'Disabled',
      secondsShort: (n) => `${n}s`,
      rescanning: 'Scanning...',
      rescanned: (n) => `Updated ${n} files`,
      updatingSw: 'Updating...',
      updatedSw: 'Updated to latest build',
      recycleBinEmpty: 'Empty',
      recycleBinSummary: (count, sizeStr) =>
        `${count} ${count === 1 ? 'video' : 'videos'} • ${sizeStr}`,
      allFilesEnabled: 'Enabled • Silent direct delete',
      allFilesDisabled: 'Not enabled • Tap to enable',
    },
    folderFilterModal: {
      title: 'Folder Filter & .nomedia',
      subtitle: 'Toggle which scanned folders appear in your Video & Music library',
      showNomediaLabel: 'Show Hidden & .nomedia Folders',
      showNomediaSub: 'Reveal folders starting with a dot or containing a .nomedia marker',
      foldersHeading: 'Discovered Folders',
      noFolders: 'No scanned folders yet.',
      nomediaTag: '.nomedia / Hidden',
      done: 'Done',
    },
    themes: {
      oled: { title: 'OLED Black', short: 'OLED Black', desc: 'Pure #000000 black for AMOLED' },
      dark: { title: 'Dark Studio', short: 'Dark', desc: 'Deep #09090B charcoal' },
      light: { title: 'Daylight Light', short: 'Light', desc: 'Crisp #F8FAFC surface' },
    },
    languages: {
      ar: 'العربية (RTL)',
      arShort: 'العربية',
      en: 'English (LTR)',
      enShort: 'English',
    },
    backupModal: {
      title: 'Backup & Restore (JSON)',
      subtitle: 'Export or restore pinned folders, EQ presets, favorites, and resume timestamps locally',
      exportBtn: 'Export JSON Backup',
      importBtn: 'Import JSON Backup',
      exportSuccess: 'Backup JSON file downloaded successfully.',
      importSuccess: 'Settings, favorites, EQ presets, and pinned folders restored.',
      importError: 'Invalid backup file — please choose a valid MADA JSON backup.',
    },
    qrModal: {
      title: 'Share MADA (QR)',
      subtitle: 'Scan to open MADA on the web or download on another device',
      copyUrl: 'Copy App Link',
      copiedUrl: 'Link Copied!',
      scanHint: 'Works on the web or as a local Android app with zero account login',
    },
    aboutModal: {
      title: 'About مَدى — MADA',
      subtitle: 'Local Media Player & Audio DSP Studio in the MIRVA Ecosystem',
      versionRow: 'Version: v2.5.0 (250)',
      developerRow: 'Developer: MIRVA • ميرفا',
      engineRow: 'Engine: Web Audio DSP + Native Android MediaStore Bridge',
      formatsTipTitle: 'Supported Formats & Lyrics',
      formatsTipDesc: 'Video (MP4, WebM, MKV, HLS M3U8, embedded URLs), Audio (WAV, MP3, OGG, FLAC), Subtitles & Lyrics (.srt, .vtt, .lrc).',
      streamTipTitle: 'Stream & Playback Tips',
      streamTipDesc: 'Use "Web Stream" to play direct or embedded web video links, and long-press anywhere in the player for 1.5x–3.0x speed boost.',
    },
    downloadCenter: {
      title: 'Smart Download & Install Center',
      subtitle: 'Install and update MADA for your current device',
      currentDeviceLabel: 'Your Current Device',
      platforms: {
        Android: 'Android',
        Desktop: 'Desktop',
        iOS: 'iOS',
      },
      downloadApkBtn: 'Download Android Update (APK)',
      installPwaBtn: 'Install Instant Web App (PWA)',
      installedPwaLabel: 'Running in Standalone App Mode',
      checkUpdatesBtn: 'Check for Updates Now',
      checkingUpdates: 'Checking updates...',
      upToDateMessage: 'You are on the latest available release (v2.5.0).',
      nativeBadge: 'Native Android App • v2.5.0',
      nativePackageLabel: 'Package ID',
      nativeEngineLabel: 'Active Native Engine',
      nativeEngineValue: 'Media3 Audio + Direct Storage',
      nativeUpToDateMessage: 'You are running the latest official release v2.5.0',
      nativeUpdateAvailableTitle: (tag: string) => `New release available (${tag})`,
      nativeUpdateCta: 'Update to New Release (APK)',
      installUpdateNowBtn: (version: string) => `Update App Now (v${version})`,
      updateBadgeLabel: (version: string) => `Update v${version}`,
      downloadingApk: (pct: number) => `Downloading update... ${pct}%`,
      installPermissionPrompt: 'Please enable "Allow from this source", then tap Update App Now again.',
      installerLaunchedMsg: 'Android PackageInstaller opened to complete the update.',
      nativeOfflineError: 'Unable to reach GitHub Releases — check your connection and try again.',
      quickLinksTitle: 'MADA & MIRVA Quick Links',
      officialWebLink: 'Open Official MADA Web App',
      mirvaPortalLink: 'MIRVA Ecosystem Portal',
      iosHintTitle: 'Install on Safari / iOS',
      iosHintBody: 'Tap Share in Safari, then choose "Add to Home Screen".',
      desktopHintBody: 'Use the browser address bar install icon to add MADA as a standalone desktop app.',
      whatsNewTitle: "What's New in This Release",
      whatsNewItems: [
        'Automatic 0.1s to multi-hour media detection via Android MediaStore and local folder import.',
        'MX-style multi-zone video gestures, customizable long-press boost (1.5x–3.0x), and pinch zoom.',
        '5-band Web Audio EQ studio, synced .lrc/.srt/.vtt lyrics, A-B loop & 0.1s precision WAV trimmer.',
        'Color-pinned video folders with seamless background audio Mini-Player.',
        '100% local privacy — zero cloud uploads, accounts, or tracking.',
      ],
    },
    footerVersionTitle: 'v2.5.0 مَدى • MADA',
    footerDescription:
      'Developed by MIRVA (ميرفا) — 100% local media player and audio studio with zero cloud or tracking.',
    footerMirvaSignature: 'MIRVA • ميرفا',
  },
  trash: {
    title: 'Recycle Bin',
    retentionNote: 'Deleted videos are kept for 24 hours before permanent removal',
    emptyStateTitle: 'Recycle Bin is Empty',
    emptyStateDesc: 'Videos moved to the Recycle Bin appear here and can be restored within 24 hours.',
    restoreBtn: 'Restore',
    deletePermanentlyBtn: 'Delete Permanently',
    emptyTrashNowBtn: 'Empty Trash',
    emptyTrashConfirmPrompt: 'Permanently delete all videos in the Recycle Bin? This cannot be undone.',
    movedLastVideoToast: 'Moved last video to Recycle Bin',
    movedToTrashToast: (count: number) =>
      count === 1
        ? 'Moved video to Recycle Bin (24h)'
        : `Moved ${count} videos to Recycle Bin (24h)`,
    restoredToast: 'Video restored to its original folder',
    permanentlyDeletedToast: 'Video permanently deleted',
    emptiedTrashToast: 'Recycle Bin emptied',
    allFilesDialog: {
      title: 'Enable Silent Direct Delete',
      body: 'Enable "Allow access to manage all files" once so MADA can move videos directly into its 24-hour Recycle Bin and remove them from device storage instantly with zero repeated Android system popups.',
      openSettingsBtn: 'Open Settings to Enable',
      cancelBtn: 'Cancel',
      enabledToast: 'Silent direct delete enabled successfully',
      stillDisabledToast: 'Permission not enabled yet — you can turn it on anytime in Settings → Data & Backup',
    },
  },
};

export function getTranslations(lang: AppLanguage): Translations {
  return lang === 'ar' ? AR : EN;
}
