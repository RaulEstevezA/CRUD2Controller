/**
 * Tests of the reading of conversions, with the code Mapper writes in each language.
 */
import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../importers/code/registry.ts'
import type { LanguageId } from '../surface/types.ts'
import { conversionBetween, readConversions } from './conversions.ts'

function conversions(language: LanguageId, text: string) {
  const read = LANGUAGES.find((item) => item.id === language)!.reader.read(text)
  if (!read.ok) throw new Error(read.error.code)
  return readConversions(read.file)
}

describe('readConversions', () => {
  it('reads the functions of TypeScript and Python modules', () => {
    expect(
      conversions(
        'typescript',
        "import type { User, UserDto } from './models'\n\nexport function mapUserDtoToUser(source: UserDto): User {\n  return { id: source.userId }\n}\n",
      ),
    ).toEqual([{ from: 'UserDto', to: 'User', call: { kind: 'function', name: 'mapUserDtoToUser' } }])
    expect(
      conversions(
        'python',
        'def map_user_dto_to_user(source: UserDto) -> User:\n    return User(id=source.user_id)\n\n\ndef describe(user: User) -> str:\n    return ""\n',
      ),
    ).toEqual([{ from: 'UserDto', to: 'User', call: { kind: 'function', name: 'map_user_dto_to_user' } }])
  })

  it('reads static methods in Java, C# and PHP, and MapStruct mappers', () => {
    expect(
      conversions(
        'java',
        'public final class UserDtoMapper {\n    private UserDtoMapper() {}\n    public static User toUser(UserDto source) { return null; }\n}\n',
      ),
    ).toEqual([{ from: 'UserDto', to: 'User', call: { kind: 'static', owner: 'UserDtoMapper', name: 'toUser' } }])
    expect(
      conversions(
        'java',
        'import org.mapstruct.Mapper;\n\n@Mapper\npublic interface UserDtoMapper {\n    User toUser(UserDto source);\n}\n',
      ),
    ).toEqual([{ from: 'UserDto', to: 'User', call: { kind: 'mapstruct', owner: 'UserDtoMapper', name: 'toUser' } }])
    expect(
      conversions(
        'csharp',
        'public static class UserDtoMappings\n{\n    public static User ToUser(this UserDto source) => new User();\n}\n',
      ),
    ).toEqual([{ from: 'UserDto', to: 'User', call: { kind: 'static', owner: 'UserDtoMappings', name: 'ToUser' } }])
    expect(
      conversions(
        'php',
        '<?php\nfinal class UserDtoMapper\n{\n    public static function toUser(UserDto $source): User\n    {\n        return new User();\n    }\n}\n',
      ),
    ).toEqual([{ from: 'UserDto', to: 'User', call: { kind: 'static', owner: 'UserDtoMapper', name: 'toUser' } }])
  })

  it('chooses a conversion only when one goes between the two types', () => {
    const found = conversions(
      'java',
      'class A { static Product toProduct(ProductRequest r) { return null; } static Product fromRequest(ProductRequest r) { return null; } static ProductResponse toResponse(Product p) { return null; } }',
    )
    expect(conversionBetween(found, 'ProductRequest', 'Product')).toBeNull()
    expect(conversionBetween(found, 'Product', 'ProductResponse')?.call).toEqual({ kind: 'static', owner: 'A', name: 'toResponse' })
  })
})
