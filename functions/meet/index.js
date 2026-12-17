// Makes sure "/meet" itself runs through functions/meet/_middleware.js, then serves the static page.
export const onRequest = (ctx) => ctx.next();
