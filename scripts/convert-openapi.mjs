import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../OpenAPI.json', import.meta.url)
const target = new URL('../src/shared/api/openapi3.json', import.meta.url)
const spec = JSON.parse(readFileSync(source, 'utf8'))

if (spec.openapi) {
  writeFileSync(target, JSON.stringify(spec, null, 2) + '\n')
} else {
  if (spec.swagger !== '2.0') throw new Error('Unsupported OpenAPI version')

  const paths = Object.fromEntries(Object.entries(spec.paths).map(([path, operations]) => [
    path,
    Object.fromEntries(Object.entries(operations).map(([method, operation]) => [
      method,
      convertOperation(operation),
    ])),
  ]))
  const converted = {
    openapi: '3.0.3',
    info: spec.info,
    servers: [{ url: spec.basePath || '/' }],
    paths,
    components: { schemas: spec.definitions, securitySchemes: spec.securityDefinitions },
  }
  writeFileSync(target, JSON.stringify(converted, (key, value) =>
    key === '$ref' ? value.replace(/^#\/definitions\//, '#/components/schemas/') : value, 2) + '\n')
}

function convertOperation({ consumes, produces, parameters = [], responses, ...operation }) {
  const body = parameters.find(parameter => parameter.in === 'body')
  const nonBody = parameters.filter(parameter => parameter.in !== 'body')

  if (body) {
    operation.requestBody = {
      description: body.description,
      required: body.required,
      content: content(consumes ?? spec.consumes, body.schema),
    }
  }
  if (nonBody.length) {
    operation.parameters = nonBody.map(({ name, in: location, required, description, example, ...schema }) =>
      ({ name, in: location, required, description, example, schema }))
  }
  operation.responses = Object.fromEntries(Object.entries(responses).map(([status, { schema, ...response }]) => [
    status,
    schema ? { ...response, content: content(produces ?? spec.produces, schema) } : response,
  ]))
  return operation
}

function content(mediaTypes = ['application/json'], schema) {
  return Object.fromEntries(mediaTypes.map(type => [type, { schema }]))
}
