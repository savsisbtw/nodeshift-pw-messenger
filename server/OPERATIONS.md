# Управление nodeshift.pw

Команды выполняются в каталоге службы мессенджера на сервере. Настройки доступны для записи администратору через SSH. Публичного метода для их изменения нет. Для просмотра и правки используйте следующие команды.

```sh
node control.cjs show
node control.cjs set notice "Обновление в 23:00 по Москве"
node control.cjs set notice ""
node control.cjs set features.mesh on
node control.cjs set features.video off
node control.cjs set features.video on
node control.cjs set video.width 280
node control.cjs set video.interval 160
node control.cjs set video.quality 0.46
node control.cjs set messageLimit 800
node control.cjs ratings
```

Переключатели клиента — `search`, `messages`, `contacts`, `audio`, `video`, `photos`, `clips`, `profile`, `ble`, `wifi`, `mesh`, `feedback`. Строки `intro`, `hint` и `notice` задают текст приветствия, подсказку поиска и объявление. Лимит сообщения 100–800 символов. Ширина видео 160–480 пикселей, интервал 120–500 мс, качество JPEG 0,25–0,75. Настройки применяются к интерфейсу и новым действиям. Они не заменяют проверки доступа на сервере. Приложение не исполняет переданный сервером код.

Интернет-клиент запрашивает настройки при входе, при переходе в интернет и каждые пять минут с открытым приложением. Учитывается последняя сохранённая конфигурация. В профиле доступна ручная проверка. В режиме «Рядом» автоматическая проверка отключена. Результаты голосования доступны в агрегированном виде с разбивкой по версии. Оценка 1–5 заменяется при повторном голосовании с одного аккаунта и удаляется при удалении аккаунта.

## Публикация полной версии

1. Увеличьте BUILD и VERSION в src/updates.js, Android versionCode и versionName в android/build.gradle, iOS CURRENT_PROJECT_VERSION и MARKETING_VERSION. Соберите приложения и проверьте подпись Android. Для IPA нужна отдельная подпись при установке.
2. На сервере подготовьте новый каталог releases/НОМЕР_СБОРКИ с проверенными файлами nodeshift.pw.apk, nodeshift.pw-unsigned.ipa и nodeshift.pw.exe. Старый каталог оставьте для отката. Каталог и файлы принадлежат администратору. Службе достаточно чтения. При скачивании клиент получает имена `mess.apk` и `mess.ipa`.
3. Подготовьте client.json с полями build, version, notes и увеличенной revision. Выполните `node release.cjs` в подготовленной копии каталога и проверьте SHA-256 всех файлов. Установите полученный releases/current.json, затем client.json атомарной заменой. При откате верните предыдущие два файла.
4. Проверьте GET /messenger/release и загрузки /messenger/download/android, /messenger/download/ios и /messenger/download/windows. Клиент предложит новую версию через nodeshift.pw. Установка выполняется пользователем. После обновления поверх прежней установки вопрос об оценке появляется один раз при открытых чатах и доступе в интернет.

## Служба

Нужны Node.js 22 с node:sqlite и `npm ci --ignore-scripts` в server. Укажите SSO_PUBLIC_KEY и DB_FILE. Сервер слушает 127.0.0.1:18756 за HTTPS reverse proxy. Примеры конфигурации находятся рядом с main.cjs. Закрытый ключ SSO остаётся на узле авторизации. Для проверки запустите `node --test control.test.cjs`. Подробные журналы пересылки отключены по умолчанию.
