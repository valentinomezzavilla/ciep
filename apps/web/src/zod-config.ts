import { z } from 'zod';

// La CSP de producción no permite `eval` (sin 'unsafe-eval'). Zod 4 prueba
// `new Function` la primera vez que valida un objeto y el navegador reporta esa
// prueba como violación aunque zod la atrape. En modo `jitless` no la hace.
z.config({ jitless: true });
