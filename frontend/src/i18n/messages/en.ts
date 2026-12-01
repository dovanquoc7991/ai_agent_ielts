/**
 * English UI strings: the source of truth for keys (docs/decisions/ADR-010-i18n-in-house.md).
 * Interpolation uses {name} placeholders. Write whole sentences; never join translated fragments.
 */
const en = {
  common: {
    loading: 'Loading...',
    tryAgain: 'Try again',
    continue: 'Continue',
    opensInNewTab: '(opens in new tab)',
    /** Accessible name of the shared social icons list (footer, contact cards). */
    socialMedia: 'Social media',
  },
  language: {
    /** Accessible name of the switcher; starts with the visible code (WCAG 2.5.3): "EN – Language: English". */
    switcherLabel: '{code} – Language: {language}',
    /** Language names are always shown in their own language. */
    endonym: {
      en: 'English',
      vi: 'Tiếng Việt',
    },
    code: {
      en: 'EN',
      vi: 'VI',
    },
  },
  theme: {
    group: 'Theme',
    light: 'Light',
    dark: 'Dark',
    /** The "system" mode: follows the device setting. */
    system: 'Auto',
    menu: {
      light: 'Light theme',
      dark: 'Dark theme',
      system: 'Auto theme',
    },
    /** Name of the press-to-cycle theme button: current mode, then what a press does. */
    cycle: {
      light: 'Theme: Light. Switch to Dark',
      dark: 'Theme: Dark. Switch to Auto',
      system: 'Theme: Auto. Switch to Light',
    },
  },
  shell: {
    skipToContent: 'Skip to main content',
    /** Accessible name of the promotion strip (public info bar above the header). */
    advertisement: 'Advertisement',
    /** Accessible name of the floating Zalo chat button (public pages). */
    zaloChat: 'Chat on Zalo',
  },
  nav: {
    main: 'Main',
    home: 'Home',
    library: 'Library',
    courses: 'Courses',
    pricing: 'Pricing',
    contact: 'Contact',
    /** Tooltip and hint on header tabs and Library items whose pages do not exist yet. */
    comingSoon: 'Coming soon',
    /** Items of the Library drop-down (no pages yet). */
    libraryItems: {
      listening: 'Listening',
      reading: 'Reading',
      writing: 'Writing',
      speaking: 'Speaking',
      fullTest: 'Full test',
    },
    dashboard: 'Dashboard',
    dashboardNav: 'Dashboard',
    orders: 'Orders',
    profile: 'Profile',
    admin: 'Admin',
    browsePackages: 'Browse packages',
    login: 'Sign In',
    register: 'Sign Up',
    logout: 'Log out',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    menu: 'Menu',
    accountMenu: 'Account menu',
    /** Follows the visible first name: "Ann, account menu". */
    accountMenuAfterName: ', account menu',
    /** Signed-in shell sidebar group headings. */
    groups: {
      myDesk: 'My desk',
      menu: 'Menu',
    },
    /** Signed-in shell sidebar tabs (most have no page yet: shown as "Coming soon"). */
    app: {
      dashboard: 'Dashboard',
      schedule: 'My schedule',
      games: 'Games',
      flashcards: 'Flashcards',
      aiLearning: 'Learn with AI',
      help: 'Help',
      settings: 'Settings',
    },
    /** Accessible name of the signed-in shell sidebar nav (and its drawer). */
    shellNav: 'Dashboard navigation',
    /** Sidebar item that collects the tabs that do not fit the screen height. */
    more: 'More',
    openSidebar: 'Open navigation',
    closeSidebar: 'Close navigation',
    /** Kebab button of the sidebar user panel. */
    userActions: 'Account actions',
    /** Plan badge when the customer has no active package. */
    noPackage: 'No package',
    customer: {
      overview: 'Overview',
      myPackages: 'My packages',
      orders: 'Orders',
      payments: 'Payments',
      profile: 'Profile',
    },
    adminArea: {
      overview: 'Overview',
      packages: 'Packages',
      users: 'Users',
      orders: 'Orders',
      payments: 'Payments',
      coupons: 'Coupons',
      messages: 'Messages',
      faq: 'FAQ',
      settings: 'Website settings',
      audit: 'Audit log',
    },
  },
  footer: {
    contactDetails: 'Contact details',
    product: 'Product',
    company: 'Company',
    legal: 'Legal',
    packages: 'IELTS Packages',
    about: 'About',
    contact: 'Contact',
    terms: 'Terms',
    privacy: 'Privacy',
    refund: 'Refund policy',
    copyright: '© {year} {siteName}. All rights reserved.',
  },
  /** Shared contact card (overview "Get advice today" panel and the Contact page): email and social icons. */
  contactCard: {
    title: 'Contact us',
    otherWays: 'Other ways to reach us',
  },
  home: {
    seoDescription: 'Compare IELTS mock test and practice packages by tests, time or both.',
    /** Visually hidden suffix on each "Coming soon" panel card h3 (play, ai), after a space. */
    soonSr: '(coming soon)',
    hero: {
      overline: 'IELTS mock tests and practice',
      fallbackTitle: 'IELTS mock tests and practice',
      fallbackSub: 'Choose a package by number of tests or by time, and practice when it suits you.',
      explore: 'Explore packages',
      learnMore: 'Learn more',
    },
    art: {
      listening: 'Listening',
      reading: 'Reading',
      writing: 'Writing',
      speaking: 'Speaking',
    },
    slides: {
      /** Accessible name of the hero carousel. */
      label: 'Highlights',
      roleCarousel: 'carousel',
      roleSlide: 'slide',
      /** Accessible name of each slide. */
      position: '{n} of {total}',
      /** Announced (politely) after a manual slide change (arrows, dots, keys, swipe). */
      status: 'Slide {n} of {total}: {title}',
      dots: 'Choose a slide',
      goTo: 'Go to slide {n}',
      prev: 'Previous slide',
      next: 'Next slide',
      comingSoon: 'Coming soon',
      explore: 'Explore packages',
      createAccount: 'Create account',
      aiFeedback: {
        overline: 'AI feedback · Writing & Speaking',
        title: 'Examiner-style feedback on every essay and answer',
        sub: 'See an estimated band score for each IELTS criterion and clear comments on what to fix next. Planned for a future update.',
      },
      flashcards: {
        overline: 'Vocabulary · Flashcards',
        title: 'Build the vocabulary that lifts your band score',
        sub: 'Learn topic-based IELTS words with spaced repetition that brings each word back just before you forget it. Planned for a future update.',
      },
      games: {
        overline: 'Game practice',
        title: 'Make practice a daily habit with short games',
        sub: 'Quick listening, reading and vocabulary challenges that keep you practising every day. Planned for a future update.',
      },
      /** Visible text inside the decorative flashcard illustration. */
      art: {
        word: 'ubiquitous',
        meaning: 'found everywhere',
        partOfSpeech: 'adjective',
      },
    },
    latestTests: {
      /** Heading split so the highlighted words keep each language's word order: before + highlight + after. */
      titleBefore: 'Latest ',
      titleHighlight: 'IELTS tests',
      titleAfter: '',
      sub: 'Boost your practice with real questions and mock tests',
      cta: 'Explore the test library',
      comingSoon: 'Coming soon',
      /** Small label on the decorative card covers. */
      coverLabel: 'Mock test',
      meta: {
        allSkills: '4 skills',
        questions: '{n} questions',
        minutes: '{n} min',
      },
      items: {
        academic: { title: 'IELTS Academic full mock test', period: 'November 2026' },
        general: { title: 'IELTS General Training full mock test', period: 'October 2026' },
        listening: { title: 'IELTS Listening practice set', period: 'November 2026' },
        reading: { title: 'IELTS Academic Reading practice set', period: 'October 2026' },
      },
    },
    steps: {
      /** Heading split so each language keeps its word order: number + before + highlight + after. */
      titleNumber: '4',
      titleBefore: ' steps to master ',
      titleHighlight: 'IELTS',
      titleAfter: ' with us',
      sub: 'From sign-up to an active package in four simple steps',
      /** Visually hidden label read before each card's numeral. */
      stepLabel: 'Step {n}',
      /** Status words drawn inside the decorative step illustrations. */
      art: {
        paid: 'Paid',
        active: 'Active',
      },
      account: {
        title: 'Create an account',
        text: 'Register with your email so your purchases stay in one place.',
      },
      select: {
        title: 'Select a package',
        text: 'Compare packages and choose the one that fits how you practice.',
      },
      pay: {
        title: 'Pay',
        text: 'Check out and pay. Your order shows its payment status at every step.',
      },
      access: {
        title: 'Access',
        text: 'Once payment is confirmed, your package is activated on your account.',
      },
    },
    play: {
      /** Heading split so each language keeps its word order: before + highlight + after. */
      titleBefore: 'Learn smarter with ',
      titleHighlight: 'flashcards and games',
      titleAfter: '',
      sub: 'Build vocabulary every day, play short games and climb the leaderboard. Planned for a future update.',
      comingSoon: 'Coming soon',
      flashcards: {
        title: 'Flashcards',
        text: 'Save the words you meet while practising. Spaced repetition is planned to bring each one back just before you forget it.',
        points: {
          review: 'Spaced review',
          audio: 'Audio pronunciation',
          decks: 'Your own decks',
        },
      },
      leaderboard: {
        title: 'Leaderboard',
        text: 'Earn XP from reviews and games, and see where you rank among other learners each week.',
      },
      games: {
        wordMatch: {
          title: 'Word Match',
          text: 'Pair each word with its meaning before the timer runs out.',
          skill: 'Vocabulary',
        },
        spellIt: {
          title: 'Spell It',
          text: 'Listen to a word, then spell it letter by letter.',
          skill: 'Listening',
        },
        sentenceBuilder: {
          title: 'Sentence Builder',
          text: 'Put the words in the right order to build a correct sentence.',
          skill: 'Writing',
        },
        speedQuiz: {
          title: 'Speed Quiz',
          text: 'Answer quick reading questions and keep your streak going.',
          skill: 'Reading',
        },
      },
      cta: {
        register: 'Create account',
        packages: 'Explore packages',
      },
      /** Visible text inside the decorative illustrations (aria-hidden). */
      art: {
        word: 'resilient',
        meaning: 'recovers quickly',
        know: 'Know it',
        again: 'Again',
        xp: 'XP +{n}',
        /** An English word spelled in the Spell It scene; keep it 5 letters. */
        spell: 'LEARN',
      },
    },
    ai: {
      /** Heading split so each language keeps its word order: before + highlight + after. */
      titleBefore: 'Get instant feedback on your ',
      titleHighlight: 'Writing and Speaking',
      titleAfter: '',
      sub: 'AI reads your essays and listens to your answers, then shows an estimated band and what to improve. Planned for a future update.',
      comingSoon: 'Coming soon',
      note: 'Scores are AI estimates to guide practice, not official IELTS results.',
      writing: {
        title: 'Writing feedback',
        text: 'Submit a Task 1 or Task 2 essay and see an estimated band, with comments right next to your sentences.',
      },
      speaking: {
        title: 'Speaking feedback',
        text: 'Record your answer and get notes on fluency and pronunciation, with a transcript of what you said.',
      },
      steps: {
        /** Accessible name of the 3-step list. */
        label: 'How AI feedback works',
        submit: {
          title: 'Submit',
          text: 'Upload an essay or record a spoken answer.',
        },
        analyse: {
          title: 'AI analyses',
          text: 'AI reviews your work against the IELTS marking criteria.',
        },
        report: {
          title: 'Get your report',
          text: 'See an estimated band, highlights and what to work on next.',
        },
      },
      cta: {
        register: 'Create account',
        packages: 'Explore packages',
      },
      /** Visible text inside the decorative illustrations (aria-hidden). */
      art: {
        /** Writing criteria: Task Response, Coherence and Cohesion, Lexical Resource, Grammar. */
        tr: 'TR',
        cc: 'CC',
        lr: 'LR',
        gra: 'GRA',
        /** Decorative estimate chip; "≈" marks it as an estimate. */
        band: 'Band ≈ 6.5',
        ai: 'AI',
        fluency: 'Fluency',
        pronunciation: 'Pronunciation',
        /** An English spoken answer, shown word by word; keep about 7 short words, the 4th is underlined. */
        transcript: 'I really enjoy travelling to new places',
      },
    },
    /** Closing "Get advice today" panel with a short contact form (posts to POST /api/v1/contact). */
    contact: {
      /** Split title: before + highlight + after, read as one sentence. */
      titleBefore: 'Get ',
      titleHighlight: 'advice',
      titleAfter: ' today',
      sub: 'Tell us about your IELTS goal and we will help you choose how to practise.',
      formTitle: 'Send us your question',
      name: 'Full name',
      email: 'Email address',
      phone: 'Phone number (optional)',
      message: 'Message',
      honeypot: 'Leave this field empty',
      robotCheck: 'Robot check',
      submit: 'Send request',
      legalBefore: 'By sending this request you agree to our ',
      legalLink: 'Privacy policy',
      legalAfter: '.',
      /** Fixed subject so admins can tell where the message came from. */
      subject: 'Advice request (home page)',
      errorSummary: 'Please fix the following',
      messageRequired: 'Enter your message.',
      phoneInvalid: 'Use 8 to 20 digits, spaces or + ( ) - .',
      robotRequired: 'Please complete the robot check.',
      robotFailed: 'The robot check failed. Please try again.',
      robotUnavailable: "The robot check didn't complete. Please try again.",
      rateLimitedFor: 'Too many messages. Please try again in {wait}.',
      rateLimited: 'Too many messages. Please try again in a few minutes.',
      network: 'Could not send your request. Check your connection and try again.',
      offline: 'You appear to be offline.',
      successTitle: 'Request sent',
      successText: 'Thank you. We will get back to you within business hours.',
      sendAnother: 'Send another request',
    },
  },
  auth: {
    legalTerms: 'Terms',
    legalPrivacy: 'Privacy',
    email: 'Email',
    password: 'Password',
    backToLogin: 'Back to sign in',
    errorSummary: 'Please fix the following',
    login: {
      seo: 'Sign In',
      title: 'Sign In',
      subtitle: 'Welcome back. Enter your details to continue.',
      noticeReset: 'Your password has been reset. Sign in with your new password.',
      noticeExpired: 'Your session expired. Sign in again to continue.',
      noticeRequired: 'Sign in to continue.',
      forgot: 'Forgot password?',
      remember: 'Remember me',
      submit: 'Sign In',
      newHere: 'New here?',
      createAccount: 'Sign Up',
    },
    register: {
      seo: 'Sign Up',
      title: 'Sign Up',
      subtitle: 'Create an account to buy a package and track your access.',
      name: 'Full name',
      login: 'Sign In',
      resetPassword: 'Reset your password',
      passwordHint:
        'Use at least 10 characters with upper and lower case letters and a number. A longer phrase is stronger.',
      confirm: 'Confirm password',
      terms: 'I agree to the Terms of Service and Privacy Policy',
      termsDescription: 'Read the Terms of Service and the Privacy Policy before you continue.',
      submit: 'Sign Up',
      haveAccount: 'Already have an account?',
      detailsStep: 'Step 2 of 2. Enter your details to finish signing up.',
    },
    forgot: {
      seo: 'Reset your password',
      title: 'Reset your password',
      subtitle: "Enter your email and we'll send you a link to choose a new password.",
      submit: 'Send reset link',
      sentSeo: 'Check your email',
      sentTitle: 'Check your email',
      sentBody:
        'If an account exists for {email}, we sent a link to reset your password. The link works for a limited time.',
      spam: "Didn't get it? Check your spam folder.",
      sendAgain: 'Send again',
      sendAgainIn: 'Send again in {seconds}s',
      differentEmail: 'Use a different email',
      canSendAgain: 'You can send again now.',
    },
    reset: {
      seo: 'Choose a new password',
      title: 'Choose a new password',
      subtitle: 'For {email}',
      newPassword: 'New password',
      hint: 'Use at least 10 characters with upper and lower case letters and a number.',
      confirm: 'Confirm new password',
      submit: 'Reset password',
      invalidTitle: 'This reset link is invalid or has expired',
      invalidBody: 'Request a new one to continue.',
      requestNew: 'Request a new link',
    },
    verify: {
      seo: 'Verify your email',
      title: 'Verify your email',
      verifyingTitle: 'Verifying your email',
      verifying: 'Verifying...',
      verifiedSeo: 'Email verified',
      verifiedTitle: 'Email verified',
      verifiedBody: 'Thanks. Your email address is confirmed.',
      login: 'Sign In',
      browse: 'Browse packages',
      invalidTitle: 'This link is invalid or has expired',
      invalidBody: 'Request a new verification email to continue.',
      failedTitle: "We couldn't verify your email",
      failedBody: 'Something went wrong. Please try again.',
      loginToResend: 'Sign in to request a new link',
      sendNewLink: 'Send a new link',
      sendFailed: "We couldn't send the email. Please try again.",
      alreadyVerified: 'Your email is already verified.',
      pendingBody: 'We sent a verification link to {email}. Open it to confirm your address.',
      requiredBody: 'You need a verified email before you can check out. You can keep browsing in the meantime.',
      optionalBody: 'Verifying lets us reach you about your orders.',
      sentJustNow: 'Sent to {email} just now.',
    },
    resend: {
      label: 'Resend verification email',
      resendIn: 'Resend in {seconds}s',
      started: 'Email sent. You can resend in {seconds} seconds.',
      ended: 'You can resend now.',
      toast: 'Verification email sent.',
    },
    banner: {
      title: 'Verify your email to check out',
      resend: 'Resend email',
      open: 'Open verification page',
      sent: 'Verification email sent. Check your inbox.',
      body: 'We sent a link to {email}. You can keep browsing until you are ready to buy.',
    },
    feedback: {
      credentials: 'Email or password is incorrect.',
      network: "We couldn't reach the server. Check your connection and try again.",
      server: 'Something went wrong on our side. Please try again.',
      suspended: "This account can't be used right now. Contact support.",
      contactUs: 'Contact us',
      throttledFor: 'Too many attempts. Try again in {wait}.',
      throttled: 'Too many attempts. Please wait a few minutes and try again.',
      canRetry: 'You can try again now.',
      reference: 'Reference: {id}',
    },
    wait: {
      second: '{count} second',
      seconds: '{count} seconds',
      minute: 'about {count} minute',
      minutes: 'about {count} minutes',
    },
    logout: {
      done: 'You have been logged out.',
      failed: 'Could not log out. Please try again.',
    },
    expired: {
      title: 'Your session expired',
      description: 'Sign in again to continue.',
      login: 'Sign In',
    },
    session: {
      unavailableTitle: "We couldn't check your session",
      rateLimited: 'Too many requests right now, so we could not check whether you are signed in.',
      unavailable: 'We could not check whether you are signed in. The server may be busy or unreachable.',
    },
    forbidden: {
      seoTitle: 'Access denied',
      goToDashboard: 'Go to dashboard',
    },
    social: {
      or: 'or',
      continueWith: 'Continue with {provider}',
      // Shared by sign-in (/login, /register) and Connect on the profile page, so the wording fits both.
      errors: {
        unavailable: 'This provider is not available right now. Use another way or try again later.',
        cancelled: 'The request was cancelled at the provider. You can try again.',
        failed: "We couldn't complete the request with that provider. Please try again.",
        no_email: 'Your Facebook account has no email. Sign up with email or Google instead.',
        link_required:
          'An account with this email already exists. Sign in with your password, then connect Google or Facebook from your profile.',
        unverified_email:
          "Google hasn't verified this email, so no account was created. Sign up with email, or verify the email with Google and try again.",
        link_admin: "Admin accounts can't use Google or Facebook. Sign in with your email and password.",
        suspended: "This account can't be used right now. Contact support.",
        already_linked:
          'That provider account is already connected to another user, or you already connected a different one.',
        verify_email: 'Verify your email address first, then connect Google or Facebook.',
        rate_limited: 'Too many attempts. Please try again in a minute.',
      },
      connected: {
        title: 'Connected accounts',
        help: 'Sign in with Google or Facebook instead of your password.',
        hint: 'If you disconnect your only sign-in method, use "Forgot password" to set a password.',
        notConnected: 'Not connected',
        linked: 'Connected',
        connect: 'Connect',
        connectLabel: 'Connect {provider}',
        disconnect: 'Disconnect',
        disconnectLabel: 'Disconnect {provider}',
        disconnected: '{provider} disconnected.',
        disconnectFailed: 'Could not disconnect {provider}. Please try again.',
      },
    },
  },
  password: {
    show: 'Show password',
    hide: 'Hide password',
    strength: 'Password strength: {level}',
    level: {
      tooShort: 'Too short',
      fair: 'Fair',
      good: 'Good',
      strong: 'Strong',
    },
    atLeast: 'At least {min} characters',
    met: ', met',
    notMet: ', not met',
  },
  validation: {
    emailRequired: 'Enter your email address.',
    emailInvalid: 'Enter a valid email address.',
    maxChars: 'Use {max} characters or fewer.',
    minChars: 'Use at least {min} characters.',
    passwordRequired: 'Enter a password.',
    passwordMaxBytes: 'Use {max} bytes or fewer (accented characters count as more than one).',
    passwordLower: 'Include a lowercase letter.',
    passwordUpper: 'Include an uppercase letter.',
    passwordDigit: 'Include a number.',
    nameRequired: 'Enter your full name.',
    loginPasswordRequired: 'Enter your password.',
    confirmRequired: 'Confirm your password.',
    termsRequired: 'You must accept the terms to create an account.',
    passwordMismatch: 'Passwords do not match.',
    passwordSameAsEmail: 'Choose a password different from your email.',
    phoneFormat: 'Use 6 to 32 digits, spaces or + ( ) - .',
    currentPasswordRequired: 'Enter your current password.',
    confirmNewRequired: 'Confirm your new password.',
    passwordSameAsCurrent: 'Choose a password different from your current one.',
  },
} as const

type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> }

/** Dictionary shape every locale follows. */
export type Messages = Widen<typeof en>

export default en satisfies Messages
