+++
date = '{{ .Date }}'
draft = true
title = '{{ replace .File.ContentBaseName "-" " " | title }}'
description = ''
# 第一项为主要开发方向，可选：can / cannm / faults / diagnostics / autosar / mcal
directions = ["autosar"]
# 可选：basics / advanced / practice / bugs / reference
chapter = "basics"
+++
