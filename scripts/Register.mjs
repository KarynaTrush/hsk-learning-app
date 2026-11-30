import { register } from "node:module";

const hooks = `export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if (error.code === "ERR_MODULE_NOT_FOUND" && !/\\.[a-z]+$/i.test(specifier)) return next(specifier + ".js", context);
    throw error;
  }
}`;

register("data:text/javascript," + encodeURIComponent(hooks));