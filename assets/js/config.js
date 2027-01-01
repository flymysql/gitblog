// ============================================================================
// 公共配置 —— 可在后台 /admin/settings.html 在线编辑
// 这里都是公开信息，不要把 token 等密钥放进来
// ============================================================================

export const VERSION = '20261231123018';

export const CONFIG = {
  repo: {
    owner: "flymysql",
    name: "gitblog",
    branch: "main"
  },
  authorizedUsers: ["flymysql"],
  site: {
    title: "小红鸡",
    subtitle: "AI 基础设施、分布式存储与开发实践",
    author: "Jimmy",
    logo: "/assets/brand-plane.svg",
    favicon: "/assets/brand-plane.svg",
    avatar: "https://gitpull.cn/assets/uploads/2026/05/touxiang.webp",
    description: "C++ 工程师，开源项目维护者。记录 AI 基础设施、分布式存储、开发实践与生活随笔。",
    motto: "桃李春风一杯酒，江湖夜雨十年灯。",
    url: "https://gitpull.cn",
    locale: "zh-CN",
    nav: [
      {
        name: "首页",
        href: "./"
      },
      {
        name: "归档",
        href: "archives.html"
      },
      {
        name: "系列",
        href: "series.html"
      },
      {
        name: "工具",
        href: "tools/"
      },
      {
        name: "留言板",
        href: "notes.html"
      },
      {
        name: "关于",
        href: "post/about/"
      }
    ],
    social: {
      github: "https://github.com/flymysql",
      twitter: "",
      email: "flyphp@outlook.com",
      rss: "rss.xml"
    }
  },
  // Twikoo is the reader-side comments provider. Editor uses direct GitHub authentication.
  twikoo: {
    enabled: true,
    envId: "https://comments.gitpull.cn",
    notesTerm: "gitblog-notes-feed"
  },
  analytics: {
    enabled: false,
    snippet: ""
  },
  seo: {
    indexNow: {
      enabled: true,
      key: "4f29fce49e00092468702e0e4e47b491",
      pushOnBuild: true
    },
    baiduPush: {
      enabled: true,
      site: "gitpull.cn"
    }
  },
  pageviews: {
    enabled: true,
    apiUrl: "https://comments.gitpull.cn/stats",
    showHomeStats: true,
    showPostViews: true,
    showFooterStats: true,
    label: "阅读",
    siteLabel: "次访问"
  },
  paths: {
    posts: "posts",
    index: "data/posts.json",
    uploads: "assets/uploads"
  },
  upload: {
    preferWebp: true,
    webpQuality: 0.85,
    maxWidth: 1920
  },
  theme: {
    default: "auto",
    preset: "jianshu",
    allowReaderPresetSwitch: true,
    tokens: {},
    customCss: ""
  },
  share: {
    enabled: false,
    showInPosts: true,
    showInPages: false,
    qrcodeOfPage: true
  },
  donate: {
    enabled: false,
    title: "如果这篇文章对你有帮助，欢迎请我喝杯咖啡 ☕️",
    wechat: "",
    alipay: "",
    paypal: ""
  },
  decor: {
    enabled: false,
    pcCornerImage: "assets/uploads/2026/06/pc-corner-mascot.webp"
  }
};
