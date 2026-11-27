import { normalizeSkillKey } from '../../src/lib/phase5Engine.ts';
import type {
  LearningResourcesResponse,
  OfficialLearningResource,
  SkillLearningBundle,
  YouTubeVideoResource,
} from '../../src/lib/phase5Types.ts';

const YOUTUBE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FETCH_TIMEOUT_MS = 8000;

interface YouTubeCacheEntry {
  expiresAt: number;
  retrievedAt: string;
  videos: YouTubeVideoResource[];
}

const youtubeCache = new Map<string, YouTubeCacheEntry>();

export function clearLearningResourcesCache(): void {
  youtubeCache.clear();
}

export function isYouTubeApiConfigured(): boolean {
  const key = (process.env.YOUTUBE_API_KEY || '').trim();
  return Boolean(key && key.length >= 16);
}

/**
 * Curated catalog of authentic, canonical official documentation and reputable
 * free open-curriculum URLs. Zero fabricated links or fake courses.
 */
const OFFICIAL_LEARNING_CATALOG: Record<string, Omit<OfficialLearningResource, 'skill'>[]> = {
  python: [
    {
      id: 'python_docs',
      title: 'The Python Tutorial (Official Documentation)',
      provider: 'Python Software Foundation',
      resourceType: 'official_docs',
      url: 'https://docs.python.org/3/tutorial/',
      description: 'Official language tutorial covering data structures, modules, exceptions, and classes.',
      free: true,
    },
    {
      id: 'python_pytest',
      title: 'pytest Official Getting Started Guide',
      provider: 'pytest',
      resourceType: 'official_docs',
      url: 'https://docs.pytest.org/en/stable/getting-started.html',
      description: 'Official documentation for writing reliable unit and integration tests in Python.',
      free: true,
    },
  ],
  java: [
    {
      id: 'java_dev_learn',
      title: 'Dev.java — Official Java Tutorials',
      provider: 'Oracle / OpenJDK Community',
      resourceType: 'official_docs',
      url: 'https://dev.java/learn/',
      description: 'Official modern Java tutorials covering OOP, collections, streams, and concurrency.',
      free: true,
    },
    {
      id: 'junit5_docs',
      title: 'JUnit 5 User Guide',
      provider: 'JUnit Team',
      resourceType: 'official_docs',
      url: 'https://junit.org/junit5/docs/current/user-guide/',
      description: 'Canonical guide for writing unit tests in modern Java applications.',
      free: true,
    },
  ],
  javascript: [
    {
      id: 'mdn_js_guide',
      title: 'MDN JavaScript Guide',
      provider: 'MDN Web Docs',
      resourceType: 'official_docs',
      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
      description: 'Authoritative reference and guide covering closures, promises, async/await, and modules.',
      free: true,
    },
    {
      id: 'javascript_info',
      title: 'The Modern JavaScript Tutorial',
      provider: 'javascript.info',
      resourceType: 'interactive_tutorial',
      url: 'https://javascript.info/',
      description: 'Deep, free structured tutorial from language fundamentals to browser APIs and async flows.',
      free: true,
    },
  ],
  typescript: [
    {
      id: 'ts_handbook',
      title: 'The TypeScript Handbook',
      provider: 'Microsoft TypeScript',
      resourceType: 'official_docs',
      url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
      description: 'Official handbook for narrowing, generics, utility types, and strict type safety.',
      free: true,
    },
  ],
  cpp: [
    {
      id: 'cppreference',
      title: 'cppreference.com Standard Library Reference',
      provider: 'cppreference',
      resourceType: 'reference_guide',
      url: 'https://en.cppreference.com/w/',
      description: 'Comprehensive reference for modern C++ language features and STL containers/algorithms.',
      free: true,
    },
    {
      id: 'learncpp',
      title: 'Learn C++',
      provider: 'LearnCpp.com',
      resourceType: 'open_course',
      url: 'https://www.learncpp.com/',
      description: 'Free structured curriculum covering modern C++, memory management, and best practices.',
      free: true,
    },
  ],
  csharp: [
    {
      id: 'csharp_docs',
      title: 'C# Documentation & Tutorials',
      provider: 'Microsoft Learn',
      resourceType: 'official_docs',
      url: 'https://learn.microsoft.com/en-us/dotnet/csharp/',
      description: 'Official C# language guide, async programming reference, and .NET fundamentals.',
      free: true,
    },
  ],
  go: [
    {
      id: 'go_tour',
      title: 'A Tour of Go (Interactive)',
      provider: 'The Go Project',
      resourceType: 'interactive_tutorial',
      url: 'https://go.dev/tour/welcome/1',
      description: 'Official interactive introduction to Go syntax, interfaces, goroutines, and channels.',
      free: true,
    },
    {
      id: 'go_effective',
      title: 'Effective Go & Official Documentation',
      provider: 'The Go Project',
      resourceType: 'official_docs',
      url: 'https://go.dev/doc/effective_go',
      description: 'Official guide to idiomatic Go code, error handling, and concurrency patterns.',
      free: true,
    },
  ],
  rust: [
    {
      id: 'rust_book',
      title: 'The Rust Programming Language (Official Book)',
      provider: 'Rust Project',
      resourceType: 'official_docs',
      url: 'https://doc.rust-lang.org/book/',
      description: 'Official comprehensive book covering ownership, borrowing, traits, and safe concurrency.',
      free: true,
    },
  ],
  kotlin: [
    {
      id: 'kotlin_docs',
      title: 'Kotlin Official Documentation',
      provider: 'JetBrains / Kotlin Foundation',
      resourceType: 'official_docs',
      url: 'https://kotlinlang.org/docs/home.html',
      description: 'Official Kotlin reference covering null safety, coroutines, and server/Android usage.',
      free: true,
    },
  ],
  swift: [
    {
      id: 'swift_book',
      title: 'The Swift Programming Language',
      provider: 'Swift.org',
      resourceType: 'official_docs',
      url: 'https://docs.swift.org/swift-book/documentation/the-swift-programming-language/',
      description: 'Official Swift guide covering protocols, value types, and structured concurrency.',
      free: true,
    },
  ],
  ruby: [
    {
      id: 'ruby_docs',
      title: 'Ruby Official Documentation',
      provider: 'Ruby-Lang.org',
      resourceType: 'official_docs',
      url: 'https://www.ruby-lang.org/en/documentation/',
      description: 'Official Ruby guides, core API references, and quickstart resources.',
      free: true,
    },
  ],
  php: [
    {
      id: 'php_manual',
      title: 'PHP Official Manual',
      provider: 'PHP Group',
      resourceType: 'official_docs',
      url: 'https://www.php.net/manual/en/',
      description: 'Official PHP language reference and standard library documentation.',
      free: true,
    },
  ],
  sql: [
    {
      id: 'postgres_sql_tutorial',
      title: 'PostgreSQL SQL Tutorial',
      provider: 'PostgreSQL Global Development Group',
      resourceType: 'official_docs',
      url: 'https://www.postgresql.org/docs/current/tutorial-sql.html',
      description: 'Official SQL tutorial covering joins, aggregates, updates, transactions, and window functions.',
      free: true,
    },
    {
      id: 'sqlbolt',
      title: 'SQLBolt Interactive SQL Lessons',
      provider: 'SQLBolt',
      resourceType: 'interactive_tutorial',
      url: 'https://sqlbolt.com/',
      description: 'Free interactive browser exercises practicing SELECT, JOIN, GROUP BY, and schema updates.',
      free: true,
    },
  ],
  postgresql: [
    {
      id: 'pg_docs',
      title: 'PostgreSQL Official Documentation',
      provider: 'PostgreSQL Global Development Group',
      resourceType: 'official_docs',
      url: 'https://www.postgresql.org/docs/current/',
      description: 'Canonical documentation for PostgreSQL indexing, EXPLAIN plans, JSONB, and transactions.',
      free: true,
    },
  ],
  mysql: [
    {
      id: 'mysql_docs',
      title: 'MySQL Reference Manual',
      provider: 'MySQL',
      resourceType: 'official_docs',
      url: 'https://dev.mysql.com/doc/refman/8.4/en/',
      description: 'Official reference for InnoDB storage, indexes, transactions, and query optimization.',
      free: true,
    },
  ],
  mongodb: [
    {
      id: 'mongodb_docs',
      title: 'MongoDB Manual (Official Docs)',
      provider: 'MongoDB',
      resourceType: 'official_docs',
      url: 'https://www.mongodb.com/docs/manual/',
      description: 'Official guide to document modeling, aggregation pipelines, and indexing.',
      free: true,
    },
  ],
  redis: [
    {
      id: 'redis_docs',
      title: 'Redis Official Documentation',
      provider: 'Redis',
      resourceType: 'official_docs',
      url: 'https://redis.io/docs/latest/',
      description: 'Official docs covering caching patterns, data structures, pub/sub, and TTL expiry.',
      free: true,
    },
  ],
  kafka: [
    {
      id: 'kafka_docs',
      title: 'Apache Kafka Official Documentation',
      provider: 'Apache Software Foundation',
      resourceType: 'official_docs',
      url: 'https://kafka.apache.org/documentation/',
      description: 'Official guide to topics, partitions, consumer groups, and event streaming design.',
      free: true,
    },
  ],
  react: [
    {
      id: 'react_dev',
      title: 'React Official Documentation (Learn React)',
      provider: 'React Team',
      resourceType: 'official_docs',
      url: 'https://react.dev/learn',
      description: 'Official modern React guide covering hooks, state architecture, effects, and rendering.',
      free: true,
    },
  ],
  'next.js': [
    {
      id: 'nextjs_docs',
      title: 'Next.js Official Documentation',
      provider: 'Vercel / Next.js',
      resourceType: 'official_docs',
      url: 'https://nextjs.org/docs',
      description: 'Official guide for routing, server components, data fetching, and deployment.',
      free: true,
    },
  ],
  angular: [
    {
      id: 'angular_docs',
      title: 'Angular Official Tutorials & Docs',
      provider: 'Angular Team',
      resourceType: 'official_docs',
      url: 'https://angular.dev/tutorials',
      description: 'Official interactive Angular tutorials covering components, signals, and routing.',
      free: true,
    },
  ],
  'vue.js': [
    {
      id: 'vue_docs',
      title: 'Vue.js Official Guide',
      provider: 'Vue.js',
      resourceType: 'official_docs',
      url: 'https://vuejs.org/guide/introduction.html',
      description: 'Official Vue 3 guide covering reactivity, Composition API, and components.',
      free: true,
    },
  ],
  'html/css': [
    {
      id: 'mdn_learn_web',
      title: 'MDN Learn Web Development (HTML & CSS)',
      provider: 'MDN Web Docs',
      resourceType: 'open_course',
      url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development',
      description: 'Official MDN curriculum for semantic HTML, responsive CSS Flexbox/Grid, and accessibility.',
      free: true,
    },
  ],
  'tailwind css': [
    {
      id: 'tailwind_docs',
      title: 'Tailwind CSS Official Documentation',
      provider: 'Tailwind Labs',
      resourceType: 'official_docs',
      url: 'https://tailwindcss.com/docs/styling-with-utility-classes',
      description: 'Official utility-first styling reference, responsive design, and layout guides.',
      free: true,
    },
  ],
  'node.js': [
    {
      id: 'nodejs_learn',
      title: 'Node.js Official Learn Guides',
      provider: 'OpenJS Foundation',
      resourceType: 'official_docs',
      url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
      description: 'Official Node.js guides covering the event loop, streams, async programming, and testing.',
      free: true,
    },
  ],
  'express.js': [
    {
      id: 'express_guide',
      title: 'Express.js Official Routing & Middleware Guide',
      provider: 'OpenJS Foundation',
      resourceType: 'official_docs',
      url: 'https://expressjs.com/en/guide/routing.html',
      description: 'Official Express documentation for routing, middleware, error handling, and security.',
      free: true,
    },
  ],
  'spring boot': [
    {
      id: 'spring_boot_docs',
      title: 'Spring Boot Official Reference & Guides',
      provider: 'Spring / Broadcom',
      resourceType: 'official_docs',
      url: 'https://spring.io/guides',
      description: 'Official hands-on Spring guides for building REST APIs, JPA persistence, and security.',
      free: true,
    },
  ],
  django: [
    {
      id: 'django_docs',
      title: 'Django Official Tutorial & Documentation',
      provider: 'Django Software Foundation',
      resourceType: 'official_docs',
      url: 'https://docs.djangoproject.com/en/stable/intro/tutorial01/',
      description: 'Official step-by-step Django tutorial covering models, views, ORM, and testing.',
      free: true,
    },
  ],
  flask: [
    {
      id: 'flask_docs',
      title: 'Flask Official Quickstart & Tutorial',
      provider: 'Pallets Projects',
      resourceType: 'official_docs',
      url: 'https://flask.palletsprojects.com/en/stable/tutorial/',
      description: 'Official Flask tutorial for building clean Python web services and blueprints.',
      free: true,
    },
  ],
  fastapi: [
    {
      id: 'fastapi_docs',
      title: 'FastAPI Official Tutorial — User Guide',
      provider: 'FastAPI',
      resourceType: 'official_docs',
      url: 'https://fastapi.tiangolo.com/tutorial/',
      description: 'Official tutorial covering Pydantic validation, async routes, dependency injection, and testing.',
      free: true,
    },
  ],
  'rest apis': [
    {
      id: 'mdn_http',
      title: 'MDN HTTP & REST Fundamentals',
      provider: 'MDN Web Docs',
      resourceType: 'official_docs',
      url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview',
      description: 'Authoritative reference for HTTP methods, status codes, headers, caching, and CORS.',
      free: true,
    },
  ],
  graphql: [
    {
      id: 'graphql_learn',
      title: 'GraphQL Official Learn Guide',
      provider: 'GraphQL Foundation',
      resourceType: 'official_docs',
      url: 'https://graphql.org/learn/',
      description: 'Official introduction to schemas, queries, mutations, resolvers, and pagination.',
      free: true,
    },
  ],
  microservices: [
    {
      id: 'twelve_factor',
      title: 'The Twelve-Factor App Methodology',
      provider: '12factor.net',
      resourceType: 'reference_guide',
      url: 'https://12factor.net/',
      description: 'Industry-standard engineering principles for stateless, observable, deployable services.',
      free: true,
    },
  ],
  docker: [
    {
      id: 'docker_docs',
      title: 'Docker Official Get Started Guide',
      provider: 'Docker',
      resourceType: 'official_docs',
      url: 'https://docs.docker.com/get-started/',
      description: 'Official guide covering containers, multi-stage Dockerfiles, networking, and Compose.',
      free: true,
    },
  ],
  kubernetes: [
    {
      id: 'k8s_docs',
      title: 'Kubernetes Official Tutorials & Concepts',
      provider: 'Cloud Native Computing Foundation (CNCF)',
      resourceType: 'official_docs',
      url: 'https://kubernetes.io/docs/tutorials/kubernetes-basics/',
      description: 'Official Kubernetes learning modules covering Pods, Deployments, Services, and Probes.',
      free: true,
    },
  ],
  terraform: [
    {
      id: 'terraform_docs',
      title: 'Terraform Official Tutorials',
      provider: 'HashiCorp',
      resourceType: 'official_docs',
      url: 'https://developer.hashicorp.com/terraform/tutorials',
      description: 'Official Infrastructure-as-Code tutorials covering state, modules, and safe plans.',
      free: true,
    },
  ],
  aws: [
    {
      id: 'aws_docs',
      title: 'AWS Official Documentation & Getting Started',
      provider: 'Amazon Web Services',
      resourceType: 'official_docs',
      url: 'https://docs.aws.amazon.com/',
      description: 'Official documentation for IAM, EC2, S3, Lambda, RDS, and Well-Architected guidance.',
      free: true,
    },
  ],
  'google cloud (gcp)': [
    {
      id: 'gcp_docs',
      title: 'Google Cloud Official Documentation',
      provider: 'Google Cloud',
      resourceType: 'official_docs',
      url: 'https://cloud.google.com/docs',
      description: 'Official documentation for Cloud Run, IAM, Cloud SQL, Pub/Sub, and GKE.',
      free: true,
    },
  ],
  azure: [
    {
      id: 'azure_docs',
      title: 'Microsoft Azure Official Documentation',
      provider: 'Microsoft Learn',
      resourceType: 'official_docs',
      url: 'https://learn.microsoft.com/en-us/azure/',
      description: 'Official Azure cloud tutorials, architecture guides, and service documentation.',
      free: true,
    },
  ],
  firebase: [
    {
      id: 'firebase_docs',
      title: 'Firebase Official Documentation',
      provider: 'Google Firebase',
      resourceType: 'official_docs',
      url: 'https://firebase.google.com/docs',
      description: 'Official docs for Firebase Authentication, Cloud Firestore data modeling, and Security Rules.',
      free: true,
    },
  ],
  git: [
    {
      id: 'pro_git',
      title: 'Pro Git Book (Official Free Book)',
      provider: 'Git Project',
      resourceType: 'official_docs',
      url: 'https://git-scm.com/book/en/v2',
      description: 'The canonical free Git book covering branching, rebasing, resolving conflicts, and internals.',
      free: true,
    },
  ],
  linux: [
    {
      id: 'missing_semester',
      title: 'MIT Missing Semester of Your CS Education (Shell & Tools)',
      provider: 'MIT CSAIL',
      resourceType: 'open_course',
      url: 'https://missing.csail.mit.edu/',
      description: 'Free MIT lectures on Linux shell scripting, processes, networking, and debugging tools.',
      free: true,
    },
  ],
  'ci/cd': [
    {
      id: 'gh_actions_docs',
      title: 'GitHub Actions Official Documentation',
      provider: 'GitHub',
      resourceType: 'official_docs',
      url: 'https://docs.github.com/en/actions',
      description: 'Official guide to automated testing, linting, and deployment pipelines with GitHub Actions.',
      free: true,
    },
  ],
  'machine learning': [
    {
      id: 'google_mlcc',
      title: 'Google Machine Learning Crash Course',
      provider: 'Google Developers',
      resourceType: 'open_course',
      url: 'https://developers.google.com/machine-learning/crash-course',
      description: 'Free foundational ML course with practical exercises covering evaluation, features, and overfitting.',
      free: true,
    },
    {
      id: 'sklearn_docs',
      title: 'scikit-learn User Guide',
      provider: 'scikit-learn',
      resourceType: 'official_docs',
      url: 'https://scikit-learn.org/stable/user_guide.html',
      description: 'Official documentation covering supervised/unsupervised models, pipelines, and cross-validation.',
      free: true,
    },
  ],
  'deep learning': [
    {
      id: 'pytorch_tutorials',
      title: 'PyTorch Official Tutorials',
      provider: 'Linux Foundation / PyTorch',
      resourceType: 'official_docs',
      url: 'https://pytorch.org/tutorials/',
      description: 'Hands-on official tutorials for neural networks, autograd, and training loops.',
      free: true,
    },
  ],
  pytorch: [
    {
      id: 'pytorch_docs',
      title: 'PyTorch Official Documentation & Quickstart',
      provider: 'PyTorch',
      resourceType: 'official_docs',
      url: 'https://pytorch.org/tutorials/beginner/basics/quickstart_tutorial.html',
      description: 'Official beginner-to-production PyTorch documentation and tensor fundamentals.',
      free: true,
    },
  ],
  tensorflow: [
    {
      id: 'tf_docs',
      title: 'TensorFlow Official Tutorials',
      provider: 'TensorFlow',
      resourceType: 'official_docs',
      url: 'https://www.tensorflow.org/tutorials',
      description: 'Official TensorFlow & Keras guides for model building, evaluation, and serving.',
      free: true,
    },
  ],
  spark: [
    {
      id: 'spark_docs',
      title: 'Apache Spark Official Documentation',
      provider: 'Apache Software Foundation',
      resourceType: 'official_docs',
      url: 'https://spark.apache.org/docs/latest/',
      description: 'Official guide for PySpark, Spark SQL, DataFrames, and distributed data processing.',
      free: true,
    },
  ],
  'data structures & algorithms': [
    {
      id: 'cp_algorithms',
      title: 'CP-Algorithms Reference',
      provider: 'CP-Algorithms Open Project',
      resourceType: 'reference_guide',
      url: 'https://cp-algorithms.com/',
      description: 'Open, rigorous explanations and implementations of core data structures and graph/DP algorithms.',
      free: true,
    },
    {
      id: 'mit_ocw_6006',
      title: 'MIT OpenCourseWare 6.006 — Introduction to Algorithms',
      provider: 'MIT OpenCourseWare',
      resourceType: 'open_course',
      url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/',
      description: 'Free MIT course notes, problem sets, and lecture videos on algorithmic analysis and data structures.',
      free: true,
    },
  ],
  'system design': [
    {
      id: 'sre_book',
      title: 'Google Site Reliability Engineering (Free Online Book)',
      provider: 'Google SRE',
      resourceType: 'reference_guide',
      url: 'https://sre.google/sre-book/table-of-contents/',
      description: 'Free authoritative book on reliability, load balancing, monitoring, and distributed systems.',
      free: true,
    },
  ],
  'distributed systems': [
    {
      id: 'mit_6824',
      title: 'MIT 6.5840 (6.824) Distributed Systems Course Schedule & Labs',
      provider: 'MIT PDOS',
      resourceType: 'open_course',
      url: 'https://pdos.csail.mit.edu/6.824/schedule.html',
      description: 'Public university syllabus, foundational papers (Raft, MapReduce), and hands-on distributed lab specs.',
      free: true,
    },
  ],
  'unit testing': [
    {
      id: 'vitest_docs',
      title: 'Vitest Official Guide',
      provider: 'Vitest',
      resourceType: 'official_docs',
      url: 'https://vitest.dev/guide/',
      description: 'Official documentation for fast unit and integration testing in TypeScript/JavaScript.',
      free: true,
    },
    {
      id: 'pytest_docs_testing',
      title: 'pytest Official Documentation',
      provider: 'pytest',
      resourceType: 'official_docs',
      url: 'https://docs.pytest.org/en/stable/',
      description: 'Official testing guide covering fixtures, parametrization, and mocking best practices.',
      free: true,
    },
  ],
};

export function getOfficialResourcesForSkill(skill: string): OfficialLearningResource[] {
  const key = normalizeSkillKey(skill);
  const direct = OFFICIAL_LEARNING_CATALOG[key];
  if (direct && direct.length > 0) {
    return direct.map((item) => ({
      ...item,
      skill,
    }));
  }

  // Fallback for unlisted skills: never invent a fake URL — return empty official list (caller shows transparent notice + YouTube search link)
  return [];
}

function buildYouTubeSearchUrl(skill: string): string {
  const q = `${skill.trim()} tutorial project engineering`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

async function fetchYouTubeVideosForSkill(
  skill: string,
  forceRefresh: boolean
): Promise<{
  videos: YouTubeVideoResource[];
  status: 'ok' | 'not_configured' | 'error';
  notice: string;
  retrievedAt: string;
}> {
  const retrievedAt = new Date().toISOString();
  if (!isYouTubeApiConfigured()) {
    return {
      videos: [],
      status: 'not_configured',
      notice:
        'YOUTUBE_API_KEY is not configured on the server. Add YOUTUBE_API_KEY in AI Studio Secrets to fetch live YouTube Data API v3 tutorials (no videos were fabricated).',
      retrievedAt,
    };
  }

  const cacheKey = normalizeSkillKey(skill);
  if (!forceRefresh) {
    const cached = youtubeCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return {
        videos: cached.videos,
        status: 'ok',
        notice: 'Live tutorials retrieved from YouTube Data API v3 (cached <15m).',
        retrievedAt: cached.retrievedAt,
      };
    }
  }

  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: '4',
    relevanceLanguage: 'en',
    safeSearch: 'strict',
    videoEmbeddable: 'true',
    q: `${skill.trim()} tutorial practical project`,
    key: process.env.YOUTUBE_API_KEY!.trim(),
  });

  const url = `https://www.googleapis.com/youtube/v3/search?${params.toString()}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'EvidenceLens/1.0 (Career Evidence Platform)' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`YouTube Data API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelTitle?: string;
          publishedAt?: string;
          description?: string;
          thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
        };
      }>;
    };

    const videos: YouTubeVideoResource[] = [];
    for (const item of json.items || []) {
      const videoId = String(item.id?.videoId || '').trim();
      if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) continue;
      const title = String(item.snippet?.title || '').trim();
      const channelTitle = String(item.snippet?.channelTitle || '').trim();
      if (!title) continue;
      videos.push({
        videoId,
        title,
        channelTitle: channelTitle || 'YouTube Creator',
        publishedAt: String(item.snippet?.publishedAt || ''),
        description: String(item.snippet?.description || '').slice(0, 260),
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        thumbnailUrl:
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          '',
      });
    }

    if (youtubeCache.size > 100) {
      const oldest = youtubeCache.keys().next().value;
      if (oldest) youtubeCache.delete(oldest);
    }
    youtubeCache.set(cacheKey, {
      videos,
      retrievedAt,
      expiresAt: Date.now() + YOUTUBE_CACHE_TTL_MS,
    });

    return {
      videos,
      status: 'ok',
      notice:
        videos.length > 0
          ? `Retrieved ${videos.length} live video result(s) from YouTube Data API v3.`
          : 'YouTube Data API v3 returned no matching tutorials for this query.',
      retrievedAt,
    };
  } catch (err) {
    return {
      videos: [],
      status: 'error',
      notice:
        err instanceof Error
          ? `Could not fetch live YouTube tutorials (${err.message}).`
          : 'Could not reach YouTube Data API v3.',
      retrievedAt,
    };
  }
}

export async function fetchLearningResourcesForSkills(
  rawSkills: string[],
  forceRefresh = false
): Promise<LearningResourcesResponse> {
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const s of rawSkills) {
    const trimmed = String(s || '').trim().slice(0, 80);
    const key = normalizeSkillKey(trimmed);
    if (!trimmed || !key || seen.has(key)) continue;
    seen.add(key);
    skills.push(trimmed);
    if (skills.length >= 10) break;
  }

  const bundles: SkillLearningBundle[] = await Promise.all(
    skills.map(async (skill) => {
      const officialResources = getOfficialResourcesForSkill(skill);
      const yt = await fetchYouTubeVideosForSkill(skill, forceRefresh);
      return {
        skill,
        officialResources,
        youtubeVideos: yt.videos,
        youtubeStatus: yt.status,
        youtubeNotice: yt.notice,
        youtubeSearchFallbackUrl: buildYouTubeSearchUrl(skill),
        retrievedAt: yt.retrievedAt,
      };
    })
  );

  return {
    bundles,
    youtubeConfigured: isYouTubeApiConfigured(),
    retrievedAt: new Date().toISOString(),
  };
}
