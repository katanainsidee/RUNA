# RUNA 2.0 RC1

[Установка, обновление и история изменений](CHANGELOG.md)

Локальная студия вертикальных клипов Dota 2 для Windows x64. Анализирует завершённые записи OBS, оценивает игровые эпизоды, разборы и юмор. В редакторе можно менять границы, размещение HUD и камеры, исправлять субтитры и экспортировать MP4 H.264/AAC.

## Запуск из исходников

Понадобятся Python 3.12 x64 с Tk, Edge или Chrome с WebCodecs и PowerShell. Команды выполняются в корне проекта. Для воспроизведения готовой локальной сборки можно скопировать папки bin, runtime, lib и models из установленной RUNA в Runa и перейти к сборке EXE. Не копируйте data.

Для новой установки выполните следующие команды.

```powershell
py -3.12 -m pip install --target Runa/lib -r requirements.txt
New-Item -ItemType Directory -Force Runa/bin
Copy-Item Runa/lib/imageio_ffmpeg/binaries/ffmpeg-*.exe Runa/bin/ffmpeg.exe
```

Для NVIDIA можно дополнительно выполнить `py -3.12 -m pip install --no-deps --target Runa/lib nvidia-cublas-cu12`. На CPU выберите Small и INT8.

## Модели

Скачайте файлы с Hugging Face и положите непосредственно в указанные папки. При запуске обе модели Whisper доступны для выбора, по умолчанию используется turbo.

| Папка | Репозиторий | Файлы |
|---|---|---|
| Runa/models/turbo | [Large v3 Turbo](https://huggingface.co/mobiuslabsgmbh/faster-whisper-large-v3-turbo/tree/main) | config.json, model.bin, tokenizer.json, vocabulary.json, preprocessor_config.json |
| Runa/models/small | [Small](https://huggingface.co/Systran/faster-whisper-small/tree/main) | config.json, model.bin, tokenizer.json, vocabulary.txt |
| Runa/models/meaning | [MiniLM](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tree/main) | tokenizer.json и onnx/model_quantized.onnx под именем model.onnx |

Запустите `py -3.12 Runa/server.py`. Окно подключится к локальному серверу на 127.0.0.1.

## Сборка EXE

Лаунчер ищет Python в Runa/runtime. Для работы на этом же ПК можно создать соединение с папкой установленного Python. При переносе вместо соединения положите туда отдельную полную копию Python с DLLs, Lib и tcl. Компиляция требует .NET Framework 4.

```powershell
$pythonDir = py -3.12 -c "import sys;print(sys.base_prefix)"
if (!(Test-Path Runa/runtime)) { New-Item -ItemType Junction -Path Runa/runtime -Target $pythonDir }
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /target:winexe /codepage:65001 /win32icon:Runa/ui/runa.ico /out:RUNA.exe Runa/Launcher.cs
.\RUNA.exe
```

## Работа

Добавьте MP4/MKV в «Записях». Для быстрой проверки выберите «Фрагмент», укажите время и откройте результат. «Анализ» обрабатывает запись целиком. Наблюдение за папкой работает при открытом приложении. Автоанализ новых файлов ждёт закрытия OBS и Dota 2.

Слой можно двигать мышью и масштабировать колесом. Пробел управляет воспроизведением, Ctrl+Z отменяет правку. Сохраните стиль дискетой. Перед экспортом проверьте слова, границы и расположение героя. Детектор ориентирован на стандартный HUD 16:9. Баллы служат для сортировки.

## Модули и приватность

- features.py, speech.py и meaning.py извлекают признаки, текст и смысловые представления.
- rank.py оценивает кандидатов, выбирает границы и устраняет повторы.
- server.py и media.py отвечают за задачи, файловую библиотеку, обработку видео и сведение звука.
- ui/compose.js используется для предпросмотра и финального рендера.

Личные записи, кэш, профили, настройки и веса моделей исключены из Git. Внешний API отключён по умолчанию. При подтверждении ручного запуска передаются три уменьшенных кадра и фрагмент текста каждого кандидата. Автопубликации нет.

