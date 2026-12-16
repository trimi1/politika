FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["Politika.Api/Politika.Api.csproj", "Politika.Api/"]
RUN dotnet restore "Politika.Api/Politika.Api.csproj"

COPY ["Politika.Api/", "Politika.Api/"]
WORKDIR /src/Politika.Api
RUN dotnet publish "Politika.Api.csproj" --configuration Release --output /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build /app/publish .

ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID

ENTRYPOINT ["dotnet", "Politika.Api.dll"]
